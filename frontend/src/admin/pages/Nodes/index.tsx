import { useEffect, useRef, useState } from 'react'
import { HttpError } from '../../../shared/http'
import { adminPost, tr } from '../../api'
import { AdminModal } from '../../components/GroupDialog'
import { previewLabels } from '../../locales/preview'
import { failure, message } from '../Plans/messages'
import { useUnsavedChanges } from '../Plans/usePlanActions'
import { checkOrder, checkSave, loadNodes, sortPayload, type NodeData, type NodeRow, type NodeType, type Reconcile } from './model'
import { NodeList } from './NodeList'
import { NodeEditor } from './NodeEditor'
import './nodes.css'

type Panel = { action: 'edit', type: NodeType, row?: NodeRow } | { action: 'drop', row: NodeRow }
type Change = `${NodeType}/${'drop' | 'copy' | 'save' | 'update'}` | 'manage/sort'
const knownErrors = new Set([
    '保存失败', '创建失败', '复制失败', '服务器不存在', '节点ID不存在', '该服务器不存在', '显示状态格式不正确',
    '权限组格式不正确', '路由组格式不正确', '父节点格式不正确', '倍率格式不正确', '混淆格式不正确', '混淆设置格式不正确',
    '允许不安全格式不正确', '传输协议格式不正确', '传输协议配置有误', '规则配置有误', 'tls配置有误', 'dns配置有误',
])

export function Nodes() {
    const { t } = window.adminI18n
    const [data, setData] = useState<NodeData>()
    const [panel, setPanel] = useState<Panel>()
    const [order, setOrder] = useState<NodeRow[]>()
    const [busy, setBusy] = useState(true)
    const [stale, setStale] = useState(false)
    const [error, setError] = useState('')
    const active = useRef<AbortController | null>(null)
    const pending = useRef<Reconcile | null>(null)
    useUnsavedChanges(!!order || (busy && !!data && !panel))

    useEffect(() => {
        void refresh()
        return () => active.current?.abort()
    }, [])

    function open(next?: Panel) {
        pending.current = null
        setPanel(next)
        if (!stale) setError('')
    }

    async function refresh(path?: Change, body?: object) {
        if ((active.current && !active.current.signal.aborted) || (path && stale)) return
        const controller = new AbortController()
        active.current = controller
        const { signal } = controller
        setBusy(true)
        setError('')
        let saved = false
        try {
            if (path) {
                try {
                    saved = await adminPost('server/' + path, body ?? {}, signal) === true
                } catch (reason) {
                    if (signal.aborted) return
                    if (reason instanceof HttpError && knownErrors.has(reason.serverMessage)) {
                        setError(t(reason.serverMessage))
                        return
                    }
                    if (reason instanceof HttpError && reason.status < 500) {
                        setError(failure(reason.status, reason.serverMessage))
                        return
                    }
                }
                if (signal.aborted) return
                // Keep drafts mounted and locked until a separate read resolves a lost acknowledgement.
                if (!saved) {
                    if (data && order) pending.current = checkOrder(data.rows, order)
                    if (data && panel?.action === 'edit' && body) {
                        pending.current = checkSave(panel.type, data.rows, body, panel.row)
                    }
                    setError(message('unknown'))
                    setStale(true)
                    return
                }
                setPanel(undefined)
                setOrder(undefined)
            }
            const latest = await loadNodes(signal)
            if (signal.aborted) return
            setData(latest)
            const result = pending.current?.(latest.rows)
            if (result === 'conflict') {
                setError(tr('The list changed. Close this draft and review the refreshed list.',
                    'فهرست تغییر کرده است. پیش‌نویس را ببندید و فهرست به‌روز را بررسی کنید.',
                    '列表已更改。请关闭草稿并检查最新列表。'))
                return
            }
            if (result === 'unchanged') {
                setError(tr('The saved values are unchanged. Review your draft before submitting again.',
                    'مقادیر ذخیره‌شده تغییری نکرده‌اند. پیش از ارسال دوباره، پیش‌نویس را بررسی کنید.',
                    '已保存的内容未变。请检查草稿后再提交。'))
            } else {
                setPanel(undefined)
                setOrder(undefined)
            }
            pending.current = null
            setStale(false)
        } catch {
            if (signal.aborted) return
            setStale(true)
            setError(!data ? t('请求失败') : message(saved ? 'reload' : 'stale'))
        } finally {
            if (!signal.aborted) {
                active.current = null
                setBusy(false)
            }
        }
    }

    const feedback = error && <div role="alert" className="ant-alert ant-alert-error">{error}
        {stale && <button type="button" className="ant-btn" data-testid="node-reconcile" disabled={busy}
            onClick={() => refresh()}>{data ? previewLabels().refresh : previewLabels().retry}</button>}
    </div>
    return <div className="admin-plans nodes block block-bottom" aria-busy={busy}>
        <div className="bg-white">
            {!panel && feedback}
            {!data && busy && <div role="status" className="text-center p-4">
                <div className="spinner-grow text-primary" aria-hidden="true" />
                <span className="sr-only">{t('正在加载')}</span>
            </div>}
            {data && <NodeList data={data} busy={busy} disabled={busy || stale} order={order} setOrder={rows => {
                if (!rows) {
                    pending.current = null
                    if (!stale) setError('')
                }
                setOrder(rows)
            }}
                onSort={() => order && refresh('manage/sort', sortPayload(order))}
                onEdit={(type, row) => open({ action: 'edit', type, row })}
                onDelete={row => open({ action: 'drop', row })}
                onCopy={row => refresh(`${row.type}/copy`, { id: row.id })}
                onToggle={row => refresh(`${row.type}/update`, { id: row.id, show: row.visible ? 0 : 1 })} />}
        </div>
        {panel?.action === 'drop' && <AdminModal kind="confirm" title={tr('Delete node?', 'نود حذف شود؟', '删除节点？')}
            submit={t(' 删除')} danger busy={busy} disabled={stale} feedback={feedback} onClose={() => open()}
            onSubmit={() => refresh(`${panel.row.type}/drop`, { id: panel.row.id })}>
            <bdi>{panel.row.name}</bdi>
        </AdminModal>}
        {data && panel?.action === 'edit' && <NodeEditor data={data} type={panel.type} row={panel.row}
            busy={busy} locked={stale} feedback={feedback} onClose={() => open()}
            onGroups={groups => setData({ ...data, groups })}
            onSave={body => refresh(`${panel.type}/save`, body)} />}
    </div>
}
