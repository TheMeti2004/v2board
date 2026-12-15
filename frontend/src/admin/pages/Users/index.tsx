import { useCallback, useEffect, useRef, useState } from 'react'
import { adminDownload, adminGet, adminList, tr } from '../../api'
import { Pager, goFiltered, readFilters, type Filter } from '../../components/Records'
import { previewLabels } from '../../locales/preview'
import { AssignOrder } from '../Orders/AssignOrder'
import { AccountForm } from './AccountForm'
import { Bulk, ConfirmUser, bulkLabels, useActions, type BulkAction } from './Actions'
import { FilterDrawer, validFilter } from './Filters'
import { ActionMenu, Traffic, UsersTable, type Choice, type MenuTarget } from './UsersTable'
import { filterFields, type Account, type Option } from './accounts'
import './users.css'

type Panel = { kind: 'filter' | 'create' } | { kind: 'bulk', action: BulkAction } |
    { kind: 'edit' | 'assign' | 'resetSecret' | 'traffic' | 'delUser', user: Account }
interface Data { plans: Option[], groups: Option[], data: Account[], total: number }

export function Users() {
    const { t } = window.adminI18n
    const [query, setQuery] = useState(() => ({
        filter: readFilters(), current: 1, pageSize: 10, sort: '', sort_type: '',
    }))
    const [data, setData] = useState<Data>()
    const [failed, setFailed] = useState(false)
    const [dirty, setDirty] = useState(false)
    const [panel, setPanel] = useState<Panel>()
    const [menu, setMenu] = useState<MenuTarget | null>(null)
    const [notice, setNotice] = useState('')
    const [busy, setBusy] = useState(false)
    const closeMenu = useCallback(() => setMenu(null), [])
    const fields = filterFields(data?.plans ?? [])
    const applied = query.filter
    const canBulk = !!data?.total && !dirty && !!applied.length && applied.every(item => validFilter(item, fields))

    function refresh(next = { ...query }) {
        setData(undefined)
        setFailed(false)
        setNotice('')
        setQuery(next)
    }
    function close(reload = false) {
        setPanel(undefined)
        if (reload) refresh()
    }
    const actions = useActions(close)
    useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        Promise.all([
            adminList<Account>('user/fetch', query, signal),
            adminGet<Option[]>('plan/fetch', {}, signal),
            adminGet<Option[]>('server/group/fetch', {}, signal),
        ]).then(([result, plans, groups]) => {
            if (signal.aborted) return
            if (query.current > 1 && !result.data.length) return setQuery({ ...query, current: 1 })
            if (query.sort === 'updated_at') result.data.sort((a, b) => (a.alive_ip - b.alive_ip) * (query.sort_type === 'ASC' ? 1 : -1))
            setData({ ...result, plans, groups })
        }).catch(() => { if (!signal.aborted) setFailed(true) })
        return () => controller.abort()
    }, [query])

    function apply(filter: Filter[]) {
        close()
        setDirty(false)
        // Keep the applied selection when navigating back from an order.
        if (JSON.stringify(readFilters()) === JSON.stringify(filter)) refresh({ ...query, filter, current: 1 })
        else goFiltered('/user', filter)
    }
    const active = useRef<AbortController | null>(null)
    useEffect(() => () => active.current?.abort(), [])
    async function run(task: (signal: AbortSignal) => Promise<void>) {
        if (active.current) return
        const controller = new AbortController()
        active.current = controller
        setBusy(true)
        setNotice('')
        try {
            await task(controller.signal)
            setNotice(tr('Done', 'انجام شد', '完成'))
        } catch { setNotice(t('请求失败')) }
        finally {
            active.current = null
            setBusy(false)
        }
    }
    function choices(user?: Account): Choice[] {
        if (!user) return [
            { key: 'export', label: ' 导出CSV', icon: 'cloud-download', disabled: dirty,
                choose: () => run(signal => adminDownload('user/dumpCSV', { filter: applied }, 'users.csv', signal)) },
            ...(['sendMail', 'ban', 'allDel'] as const).map((action, index) => ({
                key: action, label: bulkLabels[action], icon: ['envelope', 'ban', 'trash'][index]!,
                choose: () => setPanel({ kind: 'bulk', action }), disabled: !canBulk,
            })),
        ]
        return [
            { key: 'edit', label: ' 编辑', icon: 'pencil', choose: () => setPanel({ kind: 'edit', user }) },
            { key: 'assign', label: ' 分配订单', icon: 'plus', choose: () => setPanel({ kind: 'assign', user }) },
            { key: 'copy', label: ' 复制订阅URL', icon: 'docs', choose: () => run(() => navigator.clipboard.writeText(user.subscribe_url)) },
            { key: 'reset', label: ' 重置UUID及订阅URL', icon: 'reload', choose: () => setPanel({ kind: 'resetSecret', user }) },
            { key: 'orders', label: ' TA的订单', icon: 'book-open',
                choose: () => goFiltered('/order', [{ key: 'user_id', condition: '=', value: String(user.id) }]) },
            { key: 'invite', label: ' TA的邀请', icon: 'users',
                choose: () => apply([{ key: 'invite_user_id', condition: '=', value: String(user.id) }]) },
            { key: 'traffic', label: ' TA的流量记录', icon: 'graph', choose: () => setPanel({ kind: 'traffic', user }) },
            { key: 'delete', label: ' 删除用户', icon: 'trash', choose: () => setPanel({ kind: 'delUser', user }) },
        ]
    }
    const open = (next: MenuTarget) => setMenu(menu?.anchor === next.anchor ? null : next)
    return <div className="admin-plans block border-bottom"><div className="bg-white">
        <div className="v2board-table-action plan-toolbar d-flex align-items-center">
            <div className="ant-btn-group" title={t('Tips：可以使用过滤器过滤后再使用操作对过滤的用户进行操作。')}>
                <button type="button" className={'ant-btn' + (applied.length ? ' ant-btn-primary' : '')} data-testid="user-filters"
                    disabled={!data || busy} onClick={() => setPanel({ kind: 'filter' })}>
                    <i className="si si-equalizer" aria-hidden="true" />{t(' 过滤器')}
                </button>
                <button type="button" className="ant-btn" data-testid="user-actions" disabled={!data || busy}
                    aria-haspopup="menu" aria-expanded={!!menu && !menu.user} onClick={event => open({ anchor: event.currentTarget })}>
                    <i className="si si-cursor" aria-hidden="true" /> {t('操作')}
                </button>
            </div>
            <button type="button" className="ant-btn ml-2" data-testid="user-generate" disabled={!data || busy}
                aria-label={t('创建用户')} title={t('创建用户')} onClick={() => setPanel({ kind: 'create' })}>
                <i className="si si-user-follow" aria-hidden="true" />
            </button>
        </div>
        {notice && <div role="status" className="ant-alert">{notice}</div>}
        {dirty && !panel && <div role="status" className="ant-alert">{tr('Apply filters before using bulk actions.', 'پیش از عملیات گروهی فیلترها را اعمال کنید.', '请先应用过滤条件。')}</div>}
        {failed ? <div role="alert" className="p-4 text-center">
            {t('请求失败')} <button className="ant-btn" onClick={() => refresh()}>{previewLabels().retry}</button>
            {!!applied.length && <button className="ant-btn" onClick={() => apply([])}>{t('重置')}</button>}
        </div> : !data ? <div className="p-4 text-center" role="status">{t('正在加载')}</div> : <>
            <UsersTable rows={data.data} groups={data.groups} target={menu} open={open}
                sort={query.sort} sortType={query.sort_type}
                changeSort={key => {
                    const active = query.sort === key
                    const clear = active && query.sort_type === 'DESC'
                    refresh({ ...query, current: 1, sort: clear ? '' : key, sort_type: clear ? '' : active ? 'DESC' : 'ASC' })
                }} />
            <Pager {...query} total={data.total} onChange={(current, pageSize) => refresh({ ...query, current, pageSize })} />
            {menu && <ActionMenu target={menu} choices={choices(menu.user)} close={closeMenu} />}
            {panel?.kind === 'filter' && <FilterDrawer fields={fields} applied={applied} onApply={apply}
                onDirty={() => setDirty(true)} onClose={() => close()} />}
            {panel?.kind === 'bulk' && canBulk && <Bulk action={panel.action} filter={applied} total={data.total} fields={fields} actions={actions} />}
            {(panel?.kind === 'create' || panel?.kind === 'edit') &&
                <AccountForm user={panel.kind === 'edit' ? panel.user : undefined} plans={data.plans} actions={actions} />}
            {(panel?.kind === 'delUser' || panel?.kind === 'resetSecret') &&
                <ConfirmUser user={panel.user} action={panel.kind} actions={actions} />}
            {panel?.kind === 'assign' && <AssignOrder email={panel.user.email} onClose={() => close()} onAssigned={() => close(true)} />}
            {panel?.kind === 'traffic' && <Traffic id={panel.user.id} close={() => close()} />}
        </>}
    </div></div>
}
