import { useRef, useState, useSyncExternalStore } from 'react'
import { AdminModal } from '../../components/GroupDialog'
import { previewLabels } from '../../locales/preview'
import { priceColumns, type Plan, type PlanData, type PlanState } from './planApi'
import { PlanDrawer } from './PlanDrawer'
import { RowMenu, type MenuTarget } from './RowMenu'
import { usePlanActions } from './usePlanActions'
import './plans.css'

function subscribeToHash(callback: () => void) {
    window.addEventListener('hashchange', callback)
    return () => window.removeEventListener('hashchange', callback)
}

function managementUrl() {
    const url = new URL(window.location.href)
    url.searchParams.set('ui', 'legacy')
    return url.href
}

export function Plans({ state }: { state: PlanState }) {
    const { t } = window.adminI18n
    const labels = previewLabels()
    return (
        <div className="block block-rounded">
            <div className="bg-white">
                {state.status !== 'ready' && <Toolbar />}
                {state.status === 'loading' && (
                    <div className="text-center p-4" role="status">
                        <div className="spinner-grow text-primary" aria-hidden="true" />
                        <span className="sr-only">{t('正在加载')}</span>
                    </div>
                )}
                {state.status === 'error' && (
                    <div className="text-center p-4" role="alert">
                        <p>{t('请求失败')}</p>
                        <button className="ant-btn text-dark" type="button" onClick={() => window.location.reload()}>
                            {labels.retry}
                        </button>
                    </div>
                )}
                {state.status === 'ready' && <ReadyPlans initial={state.data} />}
            </div>
        </div>
    )
}

function Toolbar({ add, disabled }: { add?: () => void, disabled?: boolean }) {
    const href = useSyncExternalStore(subscribeToHash, managementUrl)
    const { managePlans } = previewLabels()
    return (
        <div className="plan-toolbar d-flex align-items-center justify-content-between">
            <button type="button" className="ant-btn" onClick={add} disabled={!add || disabled} data-testid="plan-add">
                <i className="anticon" aria-hidden="true"><i className="si si-plus" /></i>
                <span>{window.adminI18n.t(' 添加订阅')}</span>
            </button>
            <a className="ant-btn ant-btn-icon-only text-dark" href={href}
                data-testid="exit-preview" title={managePlans} aria-label={managePlans}>
                <i className="si si-action-undo" aria-hidden="true" />
            </a>
        </div>
    )
}

type Dialog = { kind: 'edit', plan?: Plan } | { kind: 'delete', plan: Plan }

function ReadyPlans({ initial }: { initial: PlanData }) {
    const { t } = window.adminI18n
    const labels = previewLabels()
    const actions = usePlanActions(initial)
    const { data, busy, error, clearError, drop, needsRefresh, refresh } = actions
    const [dialog, setDialog] = useState<Dialog | null>(null)
    const disabled = busy || needsRefresh

    function open(next: Dialog) {
        clearError()
        setDialog(next)
    }

    function cancel() {
        if (!needsRefresh) clearError()
        setDialog(null)
    }

    const feedback = (error || needsRefresh) && (
        <div className="ant-alert ant-alert-error" role="alert">
            {error}
            {needsRefresh && (
                <button className="ant-btn" type="button" data-testid="plan-refresh"
                    disabled={busy} onClick={async () => { if (await refresh()) setDialog(null) }}>
                    {labels.refresh}
                </button>
            )}
        </div>
    )

    return (
        <>
            <Toolbar add={() => open({ kind: 'edit' })} disabled={disabled} />
            {!dialog && feedback}
            <PlanTable data={data} disabled={disabled} open={open} sort={actions.sort} update={actions.update} />
            {dialog?.kind === 'edit' && (
                <PlanDrawer plan={dialog.plan} actions={actions} feedback={feedback}
                    onCancel={cancel} onSaved={() => setDialog(null)} />
            )}
            {dialog?.kind === 'delete' && (
                <AdminModal kind="confirm" title={labels.deleteTitle} danger submit={t('删除')}
                    feedback={feedback} busy={busy} disabled={disabled} onClose={cancel}
                    onSubmit={async () => { if (await drop(dialog.plan)) setDialog(null) }}>
                    <div>{labels.deleteWarning}</div>
                    <strong><bdi>{dialog.plan.name}</bdi></strong>
                </AdminModal>
            )}
        </>
    )
}

interface TableProps extends Pick<ReturnType<typeof usePlanActions>, 'data' | 'sort' | 'update'> {
    disabled: boolean
    open: (dialog: Dialog) => void
}

function PlanTable({ data, disabled, open, sort, update }: TableProps) {
    const { t, rtl } = window.adminI18n
    const { plans, groupNames } = data
    const fixedColumn = rtl ? 'ant-table-fixed-columns-in-body' : 'plan-fixed-right'
    const [menu, setMenu] = useState<MenuTarget | null>(null)
    const dragging = useRef<number | null>(null)
    const [over, setOver] = useState<number | null>(null)

    function endDrag() {
        dragging.current = null
        setOver(null)
    }

    function toggleMenu(kind: MenuTarget['kind'], plan: Plan, index: number, anchor: HTMLButtonElement) {
        setMenu(menu?.anchor === anchor ? null : { kind, plan, index, anchor })
    }

    return (
        <div className="ant-table">
            <div className="ant-table-scroll">
                <div className="ant-table-body" role="region" aria-labelledby="plan-title" tabIndex={0}>
                    <table aria-labelledby="plan-title">
                        <thead className="ant-table-thead">
                            <tr>
                                <th scope="col">{t('排序')}</th>
                                <th scope="col">{t('销售状态')}</th>
                                <th scope="col">
                                    {t('续费 ')}
                                    <span className="far fa-question-circle" aria-hidden="true"
                                        title={t('在订阅停止销售时，已购用户是否可以续费')} />
                                    <span className="sr-only">{t('在订阅停止销售时，已购用户是否可以续费')}</span>
                                </th>
                                <th scope="col">{t('名称')}</th>
                                <th scope="col">{t('统计')}</th>
                                <th scope="col">{t('流量')}</th>
                                <th scope="col">{t('设备数限制')}</th>
                                {Object.entries(priceColumns).map(([key, label]) => (
                                    <th key={key} scope="col">{t(label)}</th>
                                ))}
                                <th scope="col">{t('权限组')}</th>
                                <th scope="col" className={fixedColumn}>{t('操作')}</th>
                            </tr>
                        </thead>
                        <tbody className="ant-table-tbody">
                            {plans.map((plan, index) => (
                                <tr key={plan.id} data-row-key={plan.id}
                                    className={over === index ? 'ant-table-row-hover' : 'bg-white'}
                                    onContextMenu={event => {
                                        if (disabled) return
                                        const anchor = event.currentTarget.querySelector<HTMLButtonElement>('.ant-dropdown-trigger')
                                        if (!anchor) return
                                        event.preventDefault()
                                        setMenu({ kind: 'actions', plan, index, anchor, x: event.clientX, y: event.clientY })
                                    }}
                                    onDragOver={event => {
                                        if (disabled || dragging.current === null) return
                                        event.preventDefault()
                                        event.dataTransfer.dropEffect = 'move'
                                        setOver(index)
                                    }}
                                    onDrop={event => {
                                        const from = dragging.current
                                        if (disabled || from === null) return
                                        event.preventDefault()
                                        endDrag()
                                        if (from !== index) void sort(from, index)
                                    }}>
                                    <td>
                                        <button type="button" className="plan-sort" data-testid="plan-sort"
                                            aria-label={`${t('排序')} · ${plan.name}`} title={t('拖动排序')}
                                            aria-haspopup="menu" aria-expanded={menu?.kind === 'sort' && menu.plan.id === plan.id}
                                            disabled={disabled || plans.length < 2} draggable={!disabled && plans.length > 1}
                                            onDragStart={event => {
                                                setMenu(null)
                                                dragging.current = index
                                                event.dataTransfer.effectAllowed = 'move'
                                                event.dataTransfer.setData('text/plain', String(plan.id))
                                            }}
                                            onDragEnd={endDrag}
                                            onClick={event => toggleMenu('sort', plan, index, event.currentTarget)}>
                                            <i className="si si-menu" aria-hidden="true" />
                                        </button>
                                    </td>
                                    {(['show', 'renew'] as const).map(flag => (
                                        <td key={flag}>
                                            <button type="button" role="switch" aria-checked={plan[flag]}
                                                data-testid={`plan-${flag}`} disabled={disabled}
                                                aria-label={`${t(flag === 'show' ? '销售状态' : '续费 ')} · ${plan.name}`}
                                                className={`ant-switch ant-switch-small${plan[flag] ? ' ant-switch-checked' : ''}`}
                                                onClick={() => update(plan, flag)} />
                                        </td>
                                    ))}
                                    <td><bdi>{plan.name}</bdi></td>
                                    <td><i className="si si-user" aria-hidden="true" /> {plan.count}</td>
                                    <td><bdi dir="ltr">{plan.transfer} GB</bdi></td>
                                    <td>{plan.deviceLimit ?? '-'}</td>
                                    {plan.prices.map(({ key, amount }) => (
                                        <td key={key}><bdi dir="ltr">{amount === null ? '-' : (amount / 100).toFixed(2)}</bdi></td>
                                    ))}
                                    <td><bdi className="ant-tag">{groupNames.get(plan.groupId) ?? plan.groupId}</bdi></td>
                                    <td className={fixedColumn}>
                                        <button type="button" className="ant-dropdown-trigger plan-link ant-btn-link" data-testid="plan-actions"
                                            aria-haspopup="menu" aria-expanded={menu?.kind === 'actions' && menu.plan.id === plan.id}
                                            disabled={disabled} onClick={event => toggleMenu('actions', plan, index, event.currentTarget)}>
                                            {t('操作 ')}<i className="fa fa-caret-down" aria-hidden="true" />
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
            {plans.length === 0 && (
                <div className="ant-table-placeholder text-dark" role="status">{t('暂无数据')}</div>
            )}
            {menu && !disabled && (
                <RowMenu key={menu.kind + menu.plan.id} target={menu} last={plans.length - 1}
                    onClose={() => setMenu(null)}
                    onEdit={() => open({ kind: 'edit', plan: menu.plan })}
                    onDelete={() => open({ kind: 'delete', plan: menu.plan })}
                    onMove={to => sort(menu.index, to)} />
            )}
        </div>
    )
}
