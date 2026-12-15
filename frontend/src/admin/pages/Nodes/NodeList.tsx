import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { EmptyTable, Pager } from '../../components/Records'
import { previewLabels } from '../../locales/preview'
import { types, type NodeData, type NodeRow, type NodeType } from './model'

interface Props {
    data: NodeData
    disabled: boolean
    busy: boolean
    order?: NodeRow[]
    setOrder: (rows?: NodeRow[]) => void
    onSort: () => void
    onEdit: (type: NodeType, row?: NodeRow) => void
    onDelete: (row: NodeRow) => void
    onCopy: (row: NodeRow) => void
    onToggle: (row: NodeRow) => void
}

type Menu = { anchor: HTMLButtonElement } & (
    { kind: 'add' | 'type' | 'group' } | { kind: 'actions', row: NodeRow, x?: number, y?: number }
)
const pageSizes = [10, 50, 100, 500]
const pageKey = 'server_manage_page_size'
const colors = { v2node: 'red', shadowsocks: 'green', vmess: 'magenta', trojan: 'gold',
    hysteria: 'default', tuic: 'purple', vless: 'blue', anytls: 'orange' }
const typeKeys = Object.keys(types) as NodeType[]

function badge(type: NodeType, label: string) {
    return <span className={'ant-tag ant-tag-' + colors[type]} title={types[type]} dir="ltr">{label}</span>
}

function hint(label: string) {
    return <i className="si si-question" role="img" aria-label={label} title={label} tabIndex={0} />
}

export function NodeList({ data, disabled, busy, order, setOrder, onSort, onEdit, onCopy, onToggle, onDelete }: Props) {
    const { t, rtl } = window.adminI18n
    const fixed = rtl ? 'ant-table-fixed-columns-in-body' : 'plan-fixed-right'
    const labels = previewLabels()
    const [menu, setMenu] = useState<Menu>()
    const [search, setSearch] = useState('')
    const [filters, setFilters] = useState<{ type: string[], group: string[] }>({ type: [], group: [] })
    const [online, setOnline] = useState(0)
    const [page, setPage] = useState(1)
    const [size, setSize] = useState(() => {
        const saved = Number(localStorage.getItem(pageKey))
        return pageSizes.includes(saved) ? saved : 10
    })
    const [notice, setNotice] = useState('')
    const dropdown = useRef<HTMLDivElement>(null)
    const dragging = useRef<number | null>(null)
    const statuses = [t(' 未运行'), t(' 无人使用或服务端上报异常'), t(' 运行正常')]

    useEffect(() => {
        if (!notice) return
        const timer = window.setTimeout(() => setNotice(''), 2500)
        return () => window.clearTimeout(timer)
    }, [notice])

    useLayoutEffect(() => {
        const popup = dropdown.current
        if (!popup || !menu) return
        const { anchor } = menu
        const rect = anchor.getBoundingClientRect()
        const context = menu.kind === 'actions' && menu.x !== undefined
        const x = context ? menu.x! : rtl ? rect.right : rect.left
        const y = context ? menu.y! : rect.bottom
        popup.style.left = Math.max(0, Math.min(rtl ? x - popup.offsetWidth : x, innerWidth - popup.offsetWidth)) + 'px'
        popup.style.top = Math.max(0, Math.min(y, innerHeight - popup.offsetHeight)) + 'px'
        popup.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })
        function outside(event: Event) {
            if (event.target instanceof Node && !popup?.contains(event.target) && !anchor.contains(event.target)) setMenu(undefined)
        }
        // Focusing a sticky action can queue a horizontal scroll without moving it.
        function moved() {
            const current = anchor.getBoundingClientRect()
            if (rect.left !== current.left || rect.top !== current.top) setMenu(undefined)
        }
        document.addEventListener('pointerdown', outside)
        document.addEventListener('focusin', outside)
        window.addEventListener('scroll', moved, true)
        window.addEventListener('resize', moved)
        return () => {
            document.removeEventListener('pointerdown', outside)
            document.removeEventListener('focusin', outside)
            window.removeEventListener('scroll', moved, true)
            window.removeEventListener('resize', moved)
        }
    }, [menu, rtl])

    function closeMenu() {
        menu?.anchor.focus({ preventScroll: true })
        setMenu(undefined)
    }
    function trigger(target: Menu) {
        setMenu(menu?.anchor === target.anchor ? undefined : target)
    }

    const needle = search.trim().toLowerCase()
    // Search only public-facing fields, never server credentials or installation instructions.
    const filtered = data.rows.filter(row => (!filters.type.length || filters.type.includes(row.type)) &&
        (!filters.group.length || row.groups.some(id => filters.group.includes(id))) &&
        (!needle || [row.id, row.parent, row.name, row.host + ':' + row.port, row.type, row.rate,
            row.values.protocol, row.values.tags, row.values.network, ...row.groups.map(id => data.groups.get(id))]
            .join(' ').toLowerCase().includes(needle)))
    if (online) filtered.sort((a, b) => online * (a.online - b.online))
    const pageNumber = Math.min(page, Math.max(1, Math.ceil(filtered.length / size)))
    const rows = order ?? filtered.slice((pageNumber - 1) * size, pageNumber * size)

    function move(from: number, to: number) {
        if (!order || disabled || from === to || !order[from] || !order[to]) return
        const next = [...order]
        next.splice(to, 0, ...next.splice(from, 1))
        setOrder(next)
    }
    async function copyHost(host: string) {
        try {
            await navigator.clipboard.writeText(host)
            setNotice(t('复制成功'))
        } catch { setNotice(t('复制失败')) }
    }

    function filterButton(kind: 'type' | 'group', title: string) {
        return <button type="button" className={'plan-link node-filter ' + (filters[kind].length ? 'text-primary' : 'text-muted')}
            aria-expanded={menu?.kind === kind} aria-haspopup="menu" aria-label={t('筛选') + ' · ' + title}
            data-testid={'node-filter-' + kind} onClick={event => trigger({ kind, anchor: event.currentTarget })}>
            <i className="fa fa-filter" aria-hidden="true" />
        </button>
    }

    function items(target: Menu) {
        if (target.kind === 'add') return typeKeys.map(type =>
            <button type="button" role="menuitem" className="ant-dropdown-menu-item" key={type}
                data-testid={'node-type-' + type} onClick={() => { closeMenu(); onEdit(type) }}>
                {badge(type, types[type])}
            </button>)
        if (target.kind === 'actions') {
            const row = target.row
            return <>
                <button type="button" role="menuitem" className="ant-dropdown-menu-item" data-testid="node-edit"
                    onClick={() => { closeMenu(); onEdit(row.type, row) }}><i className="si si-pencil" />{t(' 编辑')}</button>
                <button type="button" role="menuitem" className="ant-dropdown-menu-item" data-testid="node-copy"
                    onClick={() => { closeMenu(); onCopy(row) }}><i className="si si-docs" />{t(' 复制')}</button>
                <button type="button" role="menuitem" className="ant-dropdown-menu-item text-danger" data-testid="node-delete"
                    onClick={() => { closeMenu(); onDelete(row) }}><i className="si si-trash" />{t(' 删除')}</button>
            </>
        }
        const { kind } = target
        const choices = kind === 'type' ? Object.entries(types) : [...data.groups]
        const selected = filters[kind]
        function apply(values: string[]) {
            setFilters({ ...filters, [kind]: values })
            setPage(1)
        }
        return <>
            {choices.map(([key, label]) => {
                const checked = selected.includes(key)
                return <button type="button" role="menuitemcheckbox" className="ant-dropdown-menu-item" key={key}
                    data-testid={'node-filter-' + kind + '-' + key}
                    aria-checked={checked} onClick={() => apply(checked ? selected.filter(value => value !== key) : [...selected, key])}>
                    <i className={'si ' + (checked ? 'si-check text-primary' : 'si-plus')} aria-hidden="true" /> <bdi>{label}</bdi>
                </button>
            })}
            <button type="button" role="menuitem" className="ant-dropdown-menu-item text-primary" data-testid="node-filter-reset"
                onClick={() => { apply([]); closeMenu() }}>{t('重置')}</button>
        </>
    }

    return <>
        <div className="plan-toolbar d-flex align-items-center flex-wrap">
            <button type="button" className="ant-btn" disabled={disabled || !!order} data-testid="node-add"
                aria-expanded={menu?.kind === 'add'} aria-haspopup="menu" aria-label={t('新建节点')}
                onClick={event => trigger({ kind: 'add', anchor: event.currentTarget })}>
                <i className="si si-plus" aria-hidden="true" />
            </button>
            <input type="search" className="ant-input node-search" value={search} disabled={!!order}
                aria-label={t('输入任意关键字搜索')} placeholder={t('输入任意关键字搜索')} data-testid="node-search"
                onChange={event => { setSearch(event.currentTarget.value); setPage(1) }} />
            <div className="node-order d-flex">
                {order && <button type="button" className="ant-btn" data-testid="node-sort-cancel"
                    disabled={busy} onClick={() => setOrder()}>{t('取消')}</button>}
                <button type="button" className="ant-btn ant-btn-primary" disabled={disabled || order?.length === 0}
                    data-testid={order ? 'node-sort-save' : 'node-sort'} onClick={() => order ? onSort() : setOrder(data.rows)}>
                    {t(order ? '保存排序' : '编辑排序')}
                </button>
            </div>
        </div>
        {notice && <div className="ant-message" role="status"><div className="ant-message-notice">
            <span className="ant-message-notice-content">{notice}</span>
        </div></div>}
        <div className="ant-table">
            <div className="ant-table-scroll">
                <div className="ant-table-body overflow-auto" role="region" aria-labelledby="plan-title" tabIndex={0}>
                    <table aria-labelledby="plan-title" className={order ? 'node-sort-table' : 'node-table'}>
                        <thead className="ant-table-thead"><tr>
                            {order && <th scope="col" className="node-handle">{t('排序')}</th>}
                            <th scope="col" className="node-id">{t('节点ID')}{!order && filterButton('type', t('节点ID'))}</th>
                            {order ? <th scope="col">{t('节点')}</th> : <>
                                <th scope="col">{t('显隐')}</th>
                                <th scope="col">{t('节点 ')}{hint(statuses.join('\n'))}</th>
                                <th scope="col">{t('地址')}</th>
                                <th scope="col" className="node-users" aria-sort={online === 1 ? 'ascending' : online ? 'descending' : 'none'}>
                                    <button type="button" className="plan-link" data-testid="node-online"
                                        onClick={() => { setOnline(online === 1 ? -1 : online ? 0 : 1); setPage(1) }}>
                                        {t('人数 ')}<i className="si si-question" title={t('根据服务端上报频率而定')} />{' '}
                                        <i aria-hidden="true" className={'text-muted fa fa-sort' + (online === 1 ? '-up' : online ? '-down' : '')} />
                                    </button>
                                </th>
                                <th scope="col" className="text-center">{t('倍率 ')}{hint(t('使用的流量将乘以倍率进行扣除'))}</th>
                                <th scope="col">{t('权限组')}{filterButton('group', t('权限组'))}</th>
                                <th scope="col" className={'node-actions ' + fixed}>{t('操作')}</th>
                            </>}
                        </tr></thead>
                        <tbody className="ant-table-tbody">
                            {rows.map((row, index) => <tr key={row.key} className={row.parent ? 'child_node' : 'bg-white'}
                                data-row-key={row.key} onContextMenu={event => {
                                    if (disabled || order) return
                                    const anchor = event.currentTarget.querySelector<HTMLButtonElement>('[data-testid="node-actions"]')
                                    if (!anchor) return
                                    event.preventDefault()
                                    trigger({ kind: 'actions', anchor, row, x: event.clientX, y: event.clientY })
                                }}
                                onDragOver={event => { if (dragging.current !== null) event.preventDefault() }}
                                onDrop={event => {
                                    if (dragging.current === null) return
                                    event.preventDefault()
                                    move(dragging.current, index)
                                    dragging.current = null
                                }}>
                                {order && <td className="text-nowrap">
                                    <span className="plan-sort" draggable={!disabled} title={t('拖动排序')}
                                        onDragStart={event => {
                                            dragging.current = index
                                            event.dataTransfer.setData('text/plain', row.key)
                                        }} onDragEnd={() => { dragging.current = null }}>
                                        <i className="si si-menu" aria-hidden="true" />
                                    </span>
                                    <button type="button" className="ant-btn px-2 mx-2" aria-label={labels.moveUp}
                                        data-testid="node-up" disabled={disabled || index === 0} onClick={() => move(index, index - 1)}>↑</button>
                                    <button type="button" className="ant-btn px-2" aria-label={labels.moveDown}
                                        data-testid="node-down" disabled={disabled || index === rows.length - 1} onClick={() => move(index, index + 1)}>↓</button>
                                </td>}
                                <td>{badge(row.type, row.id + (row.parent ? ' => ' + row.parent : ''))}</td>
                                {order ? <td><bdi>{row.name}</bdi></td> : <>
                                    <td><button className={'ant-switch ant-switch-small' + (row.visible ? ' ant-switch-checked' : '')}
                                        type="button" role="switch" aria-checked={row.visible} disabled={disabled} data-testid="node-show"
                                        aria-label={t('显隐') + ' · ' + row.name} onClick={() => onToggle(row)} /></td>
                                    <td><span className="ant-badge ant-badge-status" role="img" aria-label={statuses[row.status]}
                                        title={statuses[row.status]}>
                                        <span className={'ant-badge-status-dot ant-badge-status-' + (['error', 'warning', 'processing'][row.status] ?? 'default')} />
                                    </span> <bdi>{row.name}</bdi></td>
                                    <td><button type="button" className="plan-link" title={t('复制')} data-testid="node-copy-host"
                                        onClick={() => copyHost(row.host)}><bdi dir="ltr">{row.host}:{row.port}</bdi></button></td>
                                    <td><i className="si si-user" aria-hidden="true" /> {row.online}</td>
                                    <td className="text-center"><span className="ant-tag" dir="ltr">{row.rate} x</span></td>
                                    <td>{row.groups.map(id => data.groups.has(id) &&
                                        <span key={id} className="ant-tag"><bdi>{data.groups.get(id)}</bdi></span>)}</td>
                                    <td className={'node-actions ' + fixed}>
                                        <button type="button" className="plan-link ant-btn-link text-nowrap" disabled={disabled}
                                            data-testid="node-actions" aria-haspopup="menu"
                                            aria-expanded={menu?.kind === 'actions' && menu.row === row}
                                            onClick={event => trigger({ kind: 'actions', anchor: event.currentTarget, row })}>
                                            {t('操作 ')}<i className="fa fa-caret-down" aria-hidden="true" />
                                        </button>
                                    </td>
                                </>}
                            </tr>)}
                        </tbody>
                    </table>
                </div>
            </div>
            {!rows.length && <EmptyTable />}
        </div>
        {!order && rows.length > 0 && <Pager current={pageNumber} pageSize={size} pageSizes={pageSizes} total={filtered.length}
            onChange={(current, pageSize) => { setPage(current); setSize(pageSize); localStorage.setItem(pageKey, String(pageSize)) }} />}
        {menu && <div role="menu" ref={dropdown} className="ant-dropdown plan-row-menu" onKeyDown={event => {
            if (event.key === 'Escape' || event.key === 'Tab') closeMenu()
            if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                event.preventDefault()
                const buttons = Array.from(event.currentTarget.querySelectorAll('button'))
                const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
                buttons[(index + (event.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length]?.focus()
            }
        }}><div className="ant-dropdown-menu">{items(menu)}</div></div>}
    </>
}
