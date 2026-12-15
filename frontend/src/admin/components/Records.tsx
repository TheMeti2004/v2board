import { useId, type ReactNode } from 'react'
import { tr } from '../api'
import { remember, recall } from '../selection'
import { showModal } from './GroupDialog'

export type Filter = { key: string, condition: string, value: string }
export function readFilters(): Filter[] {
    const [path, params] = location.hash.slice(1).split('?')
    const raw = recall(path ?? '', new URLSearchParams(params).get('view'))
    if (!raw) return []
    try {
        const parsed: unknown = JSON.parse(raw)
        if (!Array.isArray(parsed)) return []
        return parsed.filter(item => item && typeof item.key === 'string' && typeof item.condition === 'string' &&
            ['string', 'number'].includes(typeof item.value)).map(({ key, condition, value }) =>
            ({ key, condition, value: String(value) }))
    } catch { return [] }
}

export function goFiltered(path: string, filters: Filter[]) {
    const query = filters.length ? '?view=' + remember(path, JSON.stringify(filters)) : ''
    location.hash = '#' + path + query
}

export function EmptyTable() {
    const { t } = window.adminI18n
    return <div className="ant-table-placeholder" role="status">
        <div className="ant-empty ant-empty-normal">
            <div className="ant-empty-image" aria-hidden="true">
                <svg viewBox="0 0 64 40" width="64" fill="none">
                    <ellipse cx="32" cy="33" rx="31" ry="7" fill="currentColor" opacity=".15" />
                    <path d="M10 14 20 2Q21 1 24 1H40Q43 1 44 2L54 14V31Q54 35 50 35H14Q10 35 10 31Z"
                        stroke="currentColor" fill="white" />
                    <path d="M10 14H20Q22 14 23 17T27 20H37Q40 20 41 17T44 14H54" stroke="currentColor" />
                </svg>
            </div>
            <p className="ant-empty-description">{t('暂无数据')}</p>
        </div>
    </div>
}

interface PagerProps {
    pageSizes?: number[]
    compact?: boolean
    current: number
    total: number
    pageSize: number
    onChange: (page: number, size: number) => void
}

export function Pager({ current, pageSize, total, onChange, compact, pageSizes }: PagerProps) {
    const pages = Math.max(1, Math.ceil(total / pageSize))
    const start = Math.max(1, Math.min(pages - 4, current - 2))
    const shown = Array.from({ length: Math.min(5, pages) }, (_, n) => start + n)
    const pageLink = (n: number) =>
        <li key={n} className={'ant-pagination-item' + (current === n ? ' ant-pagination-item-active' : '')}>
            <button type="button" className="btn btn-link p-0 w-100" aria-current={current === n ? 'page' : undefined}
                onClick={() => onChange(n, pageSize)}>{n}</button>
        </li>
    return <nav className="record-pager" aria-label={tr('Pagination','صفحه‌بندی','分页')}>
        <ul className={'ant-pagination d-flex align-items-center flex-wrap' + (compact ? ' mini' : '')}>
            {!compact && <li className="ant-pagination-total-text">{tr('Total','مجموع','共')} {total}</li>}
            <li className="ant-pagination-prev">
                <button type="button" className="ant-btn px-2" disabled={current <= 1}
                    aria-label={tr('Previous','قبلی','上一页')} onClick={() => onChange(current - 1, pageSize)}>‹</button>
            </li>
            {start > 1 && pageLink(1)}
            {start > 2 && <li>…</li>}
            {shown.map(pageLink)}
            {start + shown.length < pages && <li>…</li>}
            {start + shown.length <= pages && pageLink(pages)}
            <li className="ant-pagination-next">
                <button type="button" className="ant-btn px-2" disabled={current >= pages}
                    aria-label={tr('Next','بعدی','下一页')} onClick={() => onChange(current + 1, pageSize)}>›</button>
            </li>
            {(!compact || pageSizes) && <li>
                <select className="ant-input" aria-label={tr('Page size','تعداد در صفحه','每页条数')}
                    value={pageSize} onChange={event => onChange(1, Number(event.target.value))}>
                    {(pageSizes ?? [10, 20, 50, 100, 150]).map(size =>
                        <option key={size} value={size}>{size} / {tr('page','صفحه','页')}</option>)}
                </select>
            </li>}
        </ul>
    </nav>
}

interface DrawerProps {
    title: string
    children: ReactNode
    footer?: ReactNode
    onClose: () => void
    busy?: boolean
}

export function Drawer({ title, children, footer, onClose, busy }: DrawerProps) {
    const id = useId()
    const close = () => { if (!busy) onClose() }
    return <dialog ref={showModal} className="records-drawer" aria-labelledby={id} aria-busy={busy}
        onCancel={event => { event.preventDefault(); close() }}
        onClick={event => { if (event.target === event.currentTarget) close() }}>
        <div className="ant-drawer-content">
            <div className="ant-drawer-header">
                <div className="ant-drawer-title" id={id}>{title}</div>
                <button className="ant-drawer-close" type="button" disabled={busy}
                    aria-label={window.adminI18n.t('关闭')} onClick={close}>✕</button>
            </div>
            <div className="ant-drawer-body">{children}</div>
            {footer && <div className="v2board-drawer-action">{footer}</div>}
        </div>
    </dialog>
}
