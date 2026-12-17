import { useEffect, useRef, useState } from 'react'
import { HttpError } from '../../../shared/http'
import { adminGet, adminPost, tr } from '../../api'
import { AdminModal, GroupDialog } from '../../components/GroupDialog'
import { previewLabels } from '../../locales/preview'
import { failure, message } from '../Plans/messages'
import { useUnsavedChanges } from '../Plans/usePlanActions'

type Group = { id: number, name: string, user_count: number, server_count: number }
type Dialog = { kind: 'edit', group?: Group } | { kind: 'delete', group: Group }
type Change = { id?: number, name: string } | { id: number, name?: never }

const groupErrors = new Set([
    '组不存在', '组名不能为空', '该组已被节点所使用，无法删除',
    '该组已被订阅所使用，无法删除', '该组已被用户所使用，无法删除',
])

function count(value: unknown) {
    const n = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
    if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) throw new TypeError('Invalid count')
    return n
}

async function fetchGroups(signal: AbortSignal) {
    const rows = await adminGet<Group[]>('server/group/fetch', {}, signal)
    if (!Array.isArray(rows)) throw new TypeError('Invalid group list')
    const ids = new Set<number>()
    return rows.map(row => {
        const id = count(row.id)
        if (!id || ids.has(id) || typeof row.name !== 'string') throw new TypeError('Invalid group')
        ids.add(id)
        return { id, name: row.name, user_count: count(row.user_count), server_count: count(row.server_count) }
    })
}

export function Groups() {
    const { t } = window.adminI18n
    const labels = previewLabels()
    const [groups, setGroups] = useState<Group[]>()
    const [dialog, setDialog] = useState<Dialog | null>(null)
    const [dirty, setDirty] = useState(false)
    const [busy, setBusy] = useState(true)
    const [error, setError] = useState('')
    const [stale, setStale] = useState(false)
    const active = useRef<AbortController | null>(null)
    const pending = useRef<Change | null>(null)
    const disabled = busy || stale
    useUnsavedChanges(dirty || (busy && !!dialog))

    useEffect(() => {
        void refresh()
        return () => active.current?.abort()
    }, [])

    function close() {
        setDialog(null)
        setDirty(false)
        pending.current = null
        if (!stale) setError('')
    }

    // The server returns true without the new ID. Reconcile a lost response by
    // checking the next successful read, never by repeating the write.
    async function refresh(change?: Change) {
        if (active.current && !active.current.signal.aborted) return
        const controller = new AbortController()
        active.current = controller
        const { signal } = controller
        setBusy(true)
        setError('')
        let accepted = false
        try {
            if (change) {
                try {
                    const endpoint = change.name === undefined ? 'drop' : 'save'
                    accepted = await adminPost<boolean>('server/group/' + endpoint, change, signal) === true
                } catch (reason) {
                    if (signal.aborted) return
                    if (reason instanceof HttpError) {
                        if (groupErrors.has(reason.serverMessage)) return setError(t(reason.serverMessage))
                        if (reason.status < 500) return setError(failure(reason.status, reason.serverMessage))
                    }
                }
                if (signal.aborted) return
                if (accepted) close()
                else pending.current = change
            }
            const latest = await fetchGroups(signal)
            if (signal.aborted) return
            setGroups(latest)
            setStale(false)
            const attempt = pending.current
            if (attempt) {
                pending.current = null
                const match = attempt.name === undefined
                    ? !latest.some(row => row.id === attempt.id)
                    : latest.some(row => row.name === attempt.name && (attempt.id === undefined
                        ? !groups?.some(old => old.id === row.id) : row.id === attempt.id))
                if (match) close()
                setError(message('unknown'))
            }
        } catch {
            if (signal.aborted) return
            setStale(true)
            setError(!groups ? t('请求失败') : message(accepted ? 'reload' : 'stale'))
        } finally {
            if (!signal.aborted) {
                active.current = null
                setBusy(false)
            }
        }
    }

    function open(next: Dialog) {
        setError('')
        setDialog(next)
    }

    function changeName(changed: boolean) {
        setDirty(changed)
        // A refresh of the previous submission must not close a newer draft.
        pending.current = null
        if (!stale) setError('')
    }

    function save(name: string) {
        const id = dialog?.group?.id
        if (Array.from(name).length > 255) return setError(message('longName'))
        if (groups?.some(group => group.id !== id && group.name === name)) return setError(message('groupExists'))
        void refresh(id ? { id, name } : { name })
    }

    const feedback = error && <div role="alert" className="ant-alert ant-alert-error">
        {error}
        {stale && <button className="ant-btn" type="button" disabled={busy}
            data-testid="group-refresh" onClick={() => refresh()}>{groups ? labels.refresh : labels.retry}</button>}
    </div>

    return <div className="admin-plans block block-rounded">
        <div className="bg-white">
            <div className="plan-toolbar d-flex justify-content-between align-items-center">
                <button className="ant-btn" type="button" data-testid="group-add" disabled={disabled}
                    onClick={() => open({ kind: 'edit' })}>
                    <i className="anticon" aria-hidden="true"><i className="si si-plus" /></i>
                    <span>{t(' 添加权限组')}</span>
                </button>
            </div>
            {!dialog && feedback}
            {busy && !dialog && <div className="text-center p-4" role="status">{t('正在加载')}</div>}
            {groups && <div className="ant-table ant-table-scroll v2-group-list">
                <div className="ant-table-body overflow-auto" role="region" aria-labelledby="plan-title" tabIndex={0}>
                    <table className="text-nowrap" aria-labelledby="plan-title">
                        <thead className="ant-table-thead">
                            <tr>
                                <th scope="col">{t('组ID')}</th>
                                <th scope="col">{t('组名称')}</th>
                                <th scope="col">{t('用户数量')}</th>
                                <th scope="col">{t('节点数量')}</th>
                                <th scope="col" className={window.adminI18n.rtl ? 'ant-table-fixed-columns-in-body' : 'plan-fixed-right'}>{t('操作')}</th>
                            </tr>
                        </thead>
                        <tbody className="ant-table-tbody">
                            {groups.map(group => <tr key={group.id} data-row-key={group.id} className="bg-white">
                                <td>{group.id}</td>
                                <td><bdi>{group.name}</bdi></td>
                                <td><i className="si si-user" aria-hidden="true" /> {group.user_count}</td>
                                <td><i className="fa fa-server" aria-hidden="true" /> {group.server_count}</td>
                                <td className={window.adminI18n.rtl ? 'ant-table-fixed-columns-in-body' : 'plan-fixed-right'}>
                                    <button type="button" className="plan-link ant-btn-link" disabled={disabled}
                                        data-testid="group-edit" onClick={() => open({ kind: 'edit', group })}>
                                        {t('编辑')}
                                    </button>
                                    <span className="ant-divider ant-divider-vertical" aria-hidden="true" />
                                    <button type="button" className="plan-link ant-btn-link" disabled={disabled}
                                        data-testid="group-delete" onClick={() => open({ kind: 'delete', group })}>
                                        {t('删除')}
                                    </button>
                                </td>
                            </tr>)}
                        </tbody>
                    </table>
                </div>
                {!groups.length && <div className="ant-table-placeholder text-dark" role="status">{t('暂无数据')}</div>}
            </div>}
            {dialog?.kind === 'edit' && <GroupDialog initialName={dialog.group?.name} onSave={save}
                onDirtyChange={changeName} disabled={disabled} busy={busy} feedback={feedback} onClose={close} />}
            {dialog?.kind === 'delete' && <AdminModal kind="confirm" danger submit={t('删除')}
                title={tr('Delete group?', 'گروه حذف شود؟', '删除权限组？')} feedback={feedback}
                disabled={disabled} busy={busy} onClose={close} onSubmit={() => refresh({ id: dialog.group.id })}>
                <strong><bdi>{dialog.group.name}</bdi></strong> · {t('组ID')} {dialog.group.id}
            </AdminModal>}
        </div>
    </div>
}
