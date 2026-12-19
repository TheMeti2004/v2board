import { clock } from '../../../shared/time'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { adminList, tr } from '../../api'
import { Drawer, Pager } from '../../components/Records'
import { localDate } from './Filters'
import { gigabyte, type Account, type Option } from './accounts'

const columns = [
    ['id', 'ID'], ['email', '邮箱'], ['banned', '状态'], ['plan_id', '订阅'], ['group_id', '权限组'],
    ['total_used', '已用(G)'], ['transfer_enable', '流量(G)'], ['updated_at', '设备数'], ['expired_at', '到期时间'],
    ['balance', '余额'], ['commission_balance', '佣金'], ['created_at', '加入时间'],
] as const

export interface MenuTarget { anchor: HTMLButtonElement, user?: Account, x?: number, y?: number }
interface Props {
    rows: Account[]
    groups: Option[]
    sort: string
    sortType: string
    changeSort: (key: string) => void
    target: MenuTarget | null
    open: (target: MenuTarget) => void
}

function date(seconds: number) {
    return clock.format(seconds, 'minute') || localDate(seconds).slice(0, 16).replaceAll('-', '/').replace('T', ' ')
}

export function UsersTable({ rows, groups, sort, sortType, changeSort, target, open }: Props) {
    const { t, rtl } = window.adminI18n
    const fixed = rtl ? 'ant-table-fixed-columns-in-body' : 'plan-fixed-right'
    const now = Date.now() / 1000
    return <div className="ant-table v2board-table v2-user-list">
        <div className="ant-table-scroll">
            <div className="ant-table-body overflow-auto" role="region" aria-label={t('用户管理')} tabIndex={0}>
                <table className="users-table" aria-label={t('用户管理')}>
                    <thead className="ant-table-thead"><tr>
                        {columns.map(([key, title]) => key === 'email' ? <th key={key} scope="col">{t(title)}</th> :
                            <th key={key} scope="col" aria-sort={sort !== key ? 'none' : sortType === 'ASC' ? 'ascending' : 'descending'}>
                                <button type="button" className="plan-link d-flex align-items-center"
                                    title={key === 'updated_at' ? tr('Online devices on this page', 'دستگاه‌های آنلاین در این صفحه', '本页在线设备') : undefined}
                                    onClick={() => changeSort(key)}>
                                    {t(title)}
                                    <i aria-hidden="true" className={'px-2 fa ' + (sort !== key ? 'fa-sort text-black-25' :
                                        sortType === 'ASC' ? 'fa-sort-up text-primary' : 'fa-sort-down text-primary')} />
                                </button>
                            </th>)}
                        <th scope="col" className={fixed}>{t('操作')}</th>
                    </tr></thead>
                    <tbody className="ant-table-tbody">
                        {rows.map(user => {
                            const used = Number(user.u || 0) + Number(user.d || 0)
                            const last = user.t ? t('最后在线') + ' ' + date(user.t) : t('从未在线')
                            const expiry = user.expired_at
                            return <tr key={user.id} className="bg-white" onContextMenu={event => {
                                const anchor = event.currentTarget.querySelector<HTMLButtonElement>('.ant-dropdown-trigger')
                                if (!anchor) return
                                event.preventDefault()
                                open({ user, anchor, x: event.clientX, y: event.clientY })
                            }}>
                                <td>{user.id}</td>
                                <td title={last}>
                                    <span className={'ant-badge-status-dot ant-badge-status-' + (user.t && user.t > now - 600 ? 'success' : 'default')} />
                                    <span className="sr-only">{last}</span> <bdi>{user.email}</bdi>
                                </td>
                                <td><span className={'ant-tag ant-tag-' + (user.banned ? 'red' : 'green')}>{t(user.banned ? '封禁' : '正常')}</span></td>
                                <td>{user.plan_name ?? '-'}</td>
                                <td>{groups.find(group => group.id === user.group_id)?.name ?? '-'}</td>
                                <td><span className={'ant-tag ant-tag-' + (used > user.transfer_enable ? 'red' : 'green')}>{(used / gigabyte).toFixed(2)}</span></td>
                                <td>{(user.transfer_enable / gigabyte).toFixed(2)}</td>
                                <td title={user.ips}><bdi dir="ltr">{user.alive_ip ?? 0} / {user.device_limit ?? '∞'}</bdi></td>
                                <td><bdi className={'ant-tag ant-tag-' + (expiry !== null && expiry < now ? 'red' : 'green')}>
                                    {expiry ? clock.format(expiry) || date(expiry) : expiry === null ? t('长期有效') : '-'}
                                </bdi></td>
                                <td>{(user.balance / 100).toFixed(2)}</td>
                                <td>{(user.commission_balance / 100).toFixed(2)}</td>
                                <td><bdi dir="ltr">{date(user.created_at)}</bdi></td>
                                <td className={fixed}>
                                    <button type="button" className="ant-dropdown-trigger plan-link ant-btn-link text-nowrap"
                                        data-testid="user-row-actions" aria-haspopup="menu" aria-expanded={target?.user === user}
                                        onClick={event => open({ user, anchor: event.currentTarget })}>
                                        {t('操作 ')}<i className="fa fa-caret-down" aria-hidden="true" />
                                    </button>
                                </td>
                            </tr>
                        })}
                    </tbody>
                </table>
            </div>
        </div>
        {!rows.length && <div role="status" className="ant-table-placeholder text-dark">{t('暂无数据')}</div>}
    </div>
}

export interface Choice { key: string, label: string, icon: string, choose: () => void, disabled?: boolean }

export function ActionMenu({ target, choices, close }: { target: MenuTarget, choices: Choice[], close: () => void }) {
    const ref = useRef<HTMLDivElement>(null)
    useLayoutEffect(() => {
        const node = ref.current!
        const rect = target.anchor.getBoundingClientRect()
        const x = target.x ?? rect.left
        const y = target.y ?? rect.bottom
        node.style.left = Math.max(0, Math.min(x, innerWidth - node.offsetWidth)) + 'px'
        node.style.top = Math.max(0, Math.min(y, innerHeight - node.offsetHeight)) + 'px'
        node.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true })
        function outside(event: Event) {
            if (!(event.target instanceof Node) ||
                (!node.contains(event.target) && !target.anchor.contains(event.target))) close()
        }
        document.addEventListener('pointerdown', outside)
        document.addEventListener('focusin', outside)
        window.addEventListener('resize', close)
        const scroll = () => {
            const current = target.anchor.getBoundingClientRect()
            if (current.top !== rect.top || current.left !== rect.left) close()
        }
        window.addEventListener('scroll', scroll, true)
        return () => {
            document.removeEventListener('pointerdown', outside)
            document.removeEventListener('focusin', outside)
            window.removeEventListener('resize', close)
            window.removeEventListener('scroll', scroll, true)
        }
    }, [target, close])
    function hide() { target.anchor.focus({ preventScroll: true }); close() }
    return <div role="menu" ref={ref} className="ant-dropdown plan-row-menu users-menu" onKeyDown={event => {
        if (event.key === 'Escape' || event.key === 'Tab') hide()
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'))
            const index = items.indexOf(document.activeElement as HTMLButtonElement)
            items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
        }
    }}>
        <div className="ant-dropdown-menu">
            {choices.map(item => <button key={item.key} data-testid={'user-' + item.key} role="menuitem" type="button" tabIndex={-1}
                className="ant-dropdown-menu-item" disabled={item.disabled} onClick={() => { hide(); item.choose() }}>
                <i className={'si si-' + item.icon} aria-hidden="true" />{window.adminI18n.t(item.label)}
            </button>)}
        </div>
    </div>
}

interface RecordRow { record_at: number, u: number, d: number, server_rate: number }
function bytes(n: number) {
    const unit = Math.max(0, Math.min(4, Math.floor(Math.log(n || 1) / Math.log(1024))))
    return (n / 1024 ** unit).toFixed(2) + ' ' + ['B', 'KB', 'MB', 'GB', 'TB'][unit]
}

export function Traffic({ id, close }: { id: number, close: () => void }) {
    const { t } = window.adminI18n
    const [page, setPage] = useState({ current: 1, pageSize: 10 })
    const [records, setRecords] = useState<{ data: RecordRow[], total: number }>()
    const [failed, setFailed] = useState(false)
    useEffect(() => {
        const controller = new AbortController()
        adminList<RecordRow>('stat/getStatUser', { user_id: id, ...page }, controller.signal)
            .then(result => { if (!controller.signal.aborted) setRecords(result) })
            .catch(() => { if (!controller.signal.aborted) setFailed(true) })
        return () => controller.abort()
    }, [page, id])
    return <Drawer title={t('流量记录')} onClose={close}>
        {failed ? <div role="alert">{t('请求失败')}</div> : !records ? <div role="status">{t('正在加载')}</div> : <>
            <div className="ant-table"><div className="ant-table-body overflow-auto" tabIndex={0}>
                <table><thead className="ant-table-thead"><tr>
                    {['日期', '上行', '下行', '倍率'].map(label => <th scope="col" key={label}>{t(label)}</th>)}
                </tr></thead>
                <tbody className="ant-table-tbody">
                    {records.data.map((row, i) => <tr key={i}>
                        <td><bdi dir="ltr">{clock.format(row.record_at, 'report') || localDate(row.record_at).slice(0, 10)}</bdi></td><td>{bytes(row.u)}</td>
                        <td>{bytes(row.d)}</td><td>{row.server_rate}</td>
                    </tr>)}
                </tbody></table>
            </div></div>
            {!records.total && <div className="ant-table-placeholder">{t('暂无数据')}</div>}
            <Pager {...page} total={records.total} onChange={(current, pageSize) => { setRecords(undefined); setPage({ current, pageSize }) }} />
        </>}
    </Drawer>
}
