import { useEffect, useRef, useState } from 'react'
import { HttpError } from '../../../shared/http'
import { adminGet, adminPost, tr } from '../../api'
import { AdminModal } from '../../components/GroupDialog'
import { previewLabels } from '../../locales/preview'
import { timestamp } from '../Orders/model'
import { failure, message } from '../Plans/messages'
import { NoticeEditor, type NoticeFields } from './NoticeEditor'
import './notices.css'

interface Notice extends NoticeFields {
    id: number
    show: number
    created_at: number
}

type Panel = { action: 'edit', row?: Notice } | { action: 'drop', row: Notice }
const errors = new Set(['公告不存在', '标题不能为空', '内容不能为空', '图片URL格式不正确', '标签格式不正确', '删除失败'])

export function Notices() {
    const { t, rtl } = window.adminI18n
    const fixed = rtl ? 'ant-table-fixed-columns-in-body' : 'plan-fixed-right'
    const [rows, setRows] = useState<Notice[]>()
    const [panel, setPanel] = useState<Panel>()
    const [busy, setBusy] = useState(true)
    const [failed, setFailed] = useState(false)
    const [error, setError] = useState('')
    const active = useRef<AbortController | null>(null)
    const disabled = busy || failed

    useEffect(() => {
        void refresh()
        return () => active.current?.abort()
    }, [])

    function open(next?: Panel) {
        setError('')
        setPanel(next)
    }

    async function refresh(action?: 'save' | 'drop' | 'show', body: object = {}) {
        if (active.current && !active.current.signal.aborted) return
        const controller = new AbortController()
        active.current = controller
        const { signal } = controller
        setBusy(true)
        setFailed(false)
        setError('')
        let accepted = false
        try {
            if (action) {
                try {
                    accepted = await adminPost<boolean>('notice/' + action, body, signal) === true
                    if (signal.aborted) return
                    if (!accepted) throw new HttpError(502)
                    open()
                } catch (reason) {
                    if (signal.aborted) return
                    setError(reason instanceof HttpError
                        ? errors.has(reason.serverMessage) ? t(reason.serverMessage) : failure(reason.status, reason.serverMessage)
                        : message('unknown'))
                    // A second visibility request would invert the first if only its response was lost.
                    if (action !== 'show') return
                }
            }
            const list = await adminGet<Notice[]>('notice/fetch', {}, signal)
            if (signal.aborted) return
            if (!Array.isArray(list) || list.some(row => !Number.isSafeInteger(row.id) ||
                typeof row.title !== 'string' || typeof row.content !== 'string' ||
                (row.img_url != null && typeof row.img_url !== 'string') ||
                (row.tags != null && (!Array.isArray(row.tags) || row.tags.some(tag => typeof tag !== 'string'))))) {
                throw new TypeError('Invalid announcement list')
            }
            setRows(list)
        } catch {
            if (signal.aborted) return
            setFailed(true)
            setError(accepted ? message('reload') : t('请求失败'))
        } finally {
            if (!signal.aborted) {
                active.current = null
                setBusy(false)
            }
        }
    }

    const feedback = error && <div role="alert" className="ant-alert ant-alert-error">
        {error}
        {failed && <button className="ant-btn" type="button" onClick={() => refresh()}>
            {rows ? previewLabels().refresh : previewLabels().retry}
        </button>}
    </div>

    return <div className="admin-plans notices block block-rounded" aria-busy={busy}>
        <div className="bg-white">
            <div className="plan-toolbar d-flex justify-content-between align-items-center">
                <button className="ant-btn" type="button" data-testid="notice-add" disabled={disabled}
                    onClick={() => open({ action: 'edit' })}>
                    <i className="anticon" aria-hidden="true"><i className="si si-plus" /></i>
                    <span>{t(' 添加公告')}</span>
                </button>
            </div>
            {!panel && feedback}
            {busy && !panel && <div className="text-center p-4" role="status">{t('正在加载')}</div>}
            {rows && <div className="ant-table">
                <div className="ant-table-scroll">
                    <div className="ant-table-body overflow-auto" role="region" aria-labelledby="plan-title" tabIndex={0}>
                        <table aria-labelledby="plan-title">
                            <thead className="ant-table-thead"><tr>
                                <th scope="col">#</th>
                                <th scope="col">{t('显示')}</th>
                                <th scope="col">{t('标题')}</th>
                                <th scope="col" className="text-right">{t('创建时间')}</th>
                                <th scope="col" className={rows.length ? fixed : 'text-right'}>{t('操作')}</th>
                            </tr></thead>
                            <tbody className="ant-table-tbody">
                                {rows.map(row => <tr key={row.id} data-row-key={row.id} className="bg-white">
                                    <td>{row.id}</td>
                                    <td><button type="button" role="switch" aria-checked={Number(row.show) === 1}
                                        aria-label={t('显示') + ' · ' + row.title} data-testid="notice-show" disabled={disabled}
                                        className={'ant-switch ant-switch-small' + (Number(row.show) === 1 ? ' ant-switch-checked' : '')}
                                        onClick={() => refresh('show', { id: row.id })} /></td>
                                    <td><bdi>{row.title}</bdi></td>
                                    <td className="text-right text-nowrap"><bdi dir="ltr">{timestamp(row.created_at)}</bdi></td>
                                    <td className={fixed + ' text-nowrap'}>
                                        <button className="plan-link ant-btn-link" type="button" disabled={disabled}
                                            data-testid="notice-edit" onClick={() => open({ action: 'edit', row })}>{t('编辑')}</button>
                                        <span className="ant-divider ant-divider-vertical" aria-hidden="true" />
                                        <button className="plan-link ant-btn-link" type="button" disabled={disabled}
                                            data-testid="notice-delete" onClick={() => open({ action: 'drop', row })}>{t('删除')}</button>
                                    </td>
                                </tr>)}
                            </tbody>
                        </table>
                    </div>
                </div>
                {!rows.length && <div className="ant-table-placeholder text-dark" role="status">{t('暂无数据')}</div>}
            </div>}
        </div>
        {panel?.action === 'edit' && <NoticeEditor original={panel.row} busy={busy} feedback={feedback}
            close={() => open()} save={fields => refresh('save', fields)} />}
        {panel?.action === 'drop' && <AdminModal kind="confirm" danger submit={t('删除')}
            title={tr('Delete announcement?', 'اطلاعیه حذف شود؟', '删除公告？')} feedback={feedback}
            busy={busy} disabled={disabled} onClose={() => open()} onSubmit={() => refresh('drop', { id: panel.row.id })}>
            <strong><bdi>{panel.row.title}</bdi></strong> · #{panel.row.id}
        </AdminModal>}
    </div>
}
