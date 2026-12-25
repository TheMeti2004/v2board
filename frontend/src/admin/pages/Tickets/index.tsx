import { useEffect, useId, useRef, useState } from 'react'
import { adminList, adminPost, tr } from '../../api'
import { dialogTrigger } from '../../../shared/dialog'
import { AdminModal } from '../../components/GroupDialog'
import { Pager } from '../../components/Records'
import { previewLabels } from '../../locales/preview'
import { timestamp } from '../Orders/model'
import { readTicketFilters, ticketQuery, type TicketFilters } from './filters'
import './tickets.css'

interface Ticket {
    id: number
    subject: string
    level: number
    status: number
    reply_status: number
    created_at: number
    updated_at: number
}

const pageSize = 10
const levels = ['低', '中', '高']

function ReplyFilter({ selected, apply }: { selected: number[], apply: (next: number[]) => void }) {
    const { t, rtl } = window.adminI18n
    const id = useId()
    const anchor = useRef<HTMLButtonElement>(null)
    const [draft, setDraft] = useState(selected)

    function choose(next: number[]) {
        document.getElementById(id)?.hidePopover()
        anchor.current?.focus({ preventScroll: true })
        apply(next)
    }

    return <>
        <button type="button" ref={anchor} popoverTarget={id} data-testid="ticket-filter"
            className={'anticon anticon-filter ticket-filter' + (selected.length ? ' ant-table-filter-selected' : '')}
            aria-label={t('工单状态') + ' · ' + t(' 过滤器')}>
            <i className="fa fa-filter" aria-hidden="true" />
        </button>
        <div id={id} popover="auto" className="ant-table-filter-dropdown ticket-options"
            onToggle={event => {
                if (event.newState !== 'open') return
                setDraft(selected)
                const menu = event.currentTarget
                const rect = anchor.current!.getBoundingClientRect()
                const x = rtl ? rect.left : rect.right - menu.offsetWidth
                const y = rect.bottom + menu.offsetHeight > innerHeight ? rect.top - menu.offsetHeight : rect.bottom
                menu.style.left = Math.max(0, Math.min(x, innerWidth - menu.offsetWidth)) + 'px'
                menu.style.top = Math.max(0, y) + 'px'
                menu.querySelector('input')?.focus({ preventScroll: true })
            }}>
            <div className="ant-dropdown-menu">
                {[1, 0].map(value => <label key={value} className="ant-dropdown-menu-item d-block mb-0">
                    <input type="checkbox" checked={draft.includes(value)}
                        data-testid={value ? 'ticket-replied' : 'ticket-awaiting'}
                        onChange={event => setDraft(event.target.checked
                            ? [...draft, value] : draft.filter(item => item !== value))} />
                    {' '}{t(value ? '已回复' : '待回复')}
                </label>)}
            </div>
            <div className="ant-table-filter-dropdown-btns d-flex justify-content-between">
                <button type="button" className="ticket-link ant-btn-link" data-testid="ticket-apply"
                    onClick={() => choose(draft)}>{t('确定')}</button>
                <button type="button" className="ticket-link ant-btn-link" data-testid="ticket-reset"
                    onClick={() => choose([])}>{t('重置')}</button>
            </div>
        </div>
    </>
}

export function Tickets() {
    const { t, rtl } = window.adminI18n
    const fixed = rtl ? 'ant-table-fixed-columns-in-body' : 'plan-fixed-right'
    const [filters, setFilters] = useState(readTicketFilters)
    const [email, setEmail] = useState(filters.email)
    const [result, setResult] = useState<{ data: Ticket[], total: number }>()
    const [failed, setFailed] = useState(false)
    const [target, setTarget] = useState<Ticket>()
    const [busy, setBusy] = useState(false)
    const [closeFailed, setCloseFailed] = useState(false)
    const writing = useRef<AbortController | null>(null)

    function reload(changes: Partial<TicketFilters> = {}) {
        const next = { ...filters, ...changes }
        history.replaceState(history.state, '', '#/ticket' + ticketQuery(next))
        setFailed(false)
        setResult(undefined)
        setFilters(next)
    }

    useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        adminList<Ticket>('ticket/fetch', { ...filters, pageSize }, signal).then(list => {
            if (signal.aborted) return
            if (list.data.some(row => !Number.isSafeInteger(row.id) || row.id < 1 ||
                typeof row.subject !== 'string' || ![0, 1].includes(row.status) ||
                ![0, 1].includes(row.reply_status))) throw new Error()
            const last = Math.max(1, Math.ceil(list.total / pageSize))
            if (filters.current > last) reload({ current: last })
            else setResult(list)
        }).catch(() => { if (!signal.aborted) setFailed(true) })
        return () => controller.abort()
    }, [filters])

    useEffect(() => {
        if (email.trim() === filters.email || target) return
        const timer = window.setTimeout(() => reload({ email: email.trim(), current: 1 }), 300)
        return () => window.clearTimeout(timer)
    }, [email, filters, target])

    useEffect(() => () => writing.current?.abort(), [])

    async function closeTicket() {
        if (!target || target.status || writing.current) return
        const controller = new AbortController()
        writing.current = controller
        setBusy(true)
        try {
            const ok = await adminPost<boolean>('ticket/close', { id: target.id }, controller.signal)
            if (controller.signal.aborted) return
            if (ok !== true) throw new Error()
            setTarget(undefined)
            reload()
        } catch {
            if (!controller.signal.aborted) setCloseFailed(true)
        } finally {
            writing.current = null
            if (!controller.signal.aborted) setBusy(false)
        }
    }

    return <div className="block border-bottom tickets" data-testid="ticket-list">
        <div className="bg-white">
            <div className="p-3 d-flex align-items-center justify-content-between flex-wrap ticket-toolbar">
                <div role="group" aria-label={t('工单状态')} className="ant-radio-group ant-radio-group-outline">
                    {[0, 1].map(status => <button key={status} type="button"
                        data-testid={status ? 'ticket-closed' : 'ticket-open'} aria-pressed={status === filters.status}
                        className={'ant-radio-button-wrapper' + (status === filters.status ? ' ant-radio-button-wrapper-checked' : '')}
                        onClick={() => {
                            if (status !== filters.status) reload({ status, current: 1, reply_status: [] })
                        }}>{t(status ? '已关闭' : '已开启')}</button>)}
                </div>
                <input className="ant-input" type="search" inputMode="email" dir="auto" data-testid="ticket-email"
                    aria-label={t('输入邮箱搜索')} placeholder={t('输入邮箱搜索')} value={email}
                    onChange={event => setEmail(event.target.value)} />
            </div>
            {failed ? <div role="alert" className="text-center p-4">
                <p>{t('请求失败')}</p>
                <button className="ant-btn" type="button" onClick={() => reload()}>{previewLabels().retry}</button>
            </div> : <div className="ant-table v2-ticket-list">
                <div className="ant-table-scroll">
                    <div className="ant-table-body overflow-auto" role="region" aria-label={t('工单管理')} tabIndex={0}>
                        <table aria-label={t('工单管理')}>
                            <thead className="ant-table-thead"><tr>
                                <th scope="col">#</th>
                                <th scope="col">{tr('Subject','موضوع','主题')}</th>
                                <th scope="col">{t('工单级别')}</th>
                                <th scope="col" className="ticket-status">
                                    {t('工单状态')}
                                    {!filters.status && <ReplyFilter selected={filters.reply_status}
                                        apply={reply_status => reload({ reply_status, current: 1 })} />}
                                </th>
                                <th scope="col">{t('创建时间')}</th>
                                <th scope="col">{t('最后回复')}</th>
                                <th scope="col" className={fixed}>{t('操作')}</th>
                            </tr></thead>
                            <tbody className="ant-table-tbody">{result?.data.map(row => {
                                const tone = row.status ? 'success' : row.reply_status ? 'processing' : 'error'
                                const status = row.status ? '已关闭' : row.reply_status ? '已回复' : '待回复'
                                return <tr key={row.id} className="bg-white" data-row-key={row.id}>
                                    <td>{row.id}</td>
                                    <td className="ticket-subject"><bdi>{row.subject}</bdi></td>
                                    <td>{t(levels[row.level] ?? '-')}</td>
                                    <td className="text-nowrap">
                                        <span className={'ant-badge-status-dot ant-badge-status-' + tone} /> {t(status)}
                                    </td>
                                    <td className="text-nowrap"><bdi dir="ltr">{timestamp(row.created_at)}</bdi></td>
                                    <td className="text-nowrap"><bdi dir="ltr">{timestamp(row.updated_at)}</bdi></td>
                                    <td className={fixed + ' text-nowrap'}>
                                        <a className="ticket-link" data-testid="ticket-view"
                                            href={'#/ticket/' + row.id + ticketQuery(filters)}>{t('查看')}</a>
                                        <span className="ant-divider ant-divider-vertical" aria-hidden="true" />
                                        <button className="ticket-link ant-btn-link" type="button" data-testid="ticket-close"
                                            disabled={!!row.status || busy} onClick={dialogTrigger(() => setTarget(row))}>{t('关闭')}</button>
                                    </td>
                                </tr>
                            })}</tbody>
                        </table>
                    </div>
                </div>
                {!result ? <div role="status" className="text-center p-4">
                    <div className="spinner-grow text-primary" aria-hidden="true" />
                    <span className="sr-only">{t('正在加载')}</span>
                </div> : !result.total ? <div role="status" className="ant-table-placeholder text-dark">{t('暂无数据')}</div>
                    : <Pager compact current={filters.current} pageSize={pageSize} total={result.total}
                        onChange={current => reload({ current })} />}
            </div>}
        </div>
        {target && <AdminModal kind="confirm" title={t('确定关闭此工单吗？')}
            busy={busy} disabled={closeFailed} submit={t('关闭')} danger onSubmit={closeTicket}
            onClose={() => {
                setTarget(undefined)
                if (closeFailed) reload()
                setCloseFailed(false)
            }}
            feedback={closeFailed && <div role="alert" className="ant-alert ant-alert-error">{t('关闭失败')}</div>}>
            <bdi dir="ltr">#{target.id}</bdi> · <bdi className="ticket-subject">{target.subject}</bdi>
        </AdminModal>}
    </div>
}
