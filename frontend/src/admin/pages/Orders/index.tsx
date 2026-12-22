import { useEffect, useId, useRef, useState } from 'react'
import { adminList, adminPost, tr } from '../../api'
import { AdminModal } from '../../components/GroupDialog'
import { goFiltered, Pager, readFilters } from '../../components/Records'
import { previewLabels } from '../../locales/preview'
import { useSiteCurrency } from '../../useCurrencySymbol'
import { FilterDrawer, validFilter } from '../Users/Filters'
import { AssignOrder } from './AssignOrder'
import { OrderDetails } from './OrderDetails'
import { amount, commissionHint, commissions, cycle, orderError, orderFields, orderHint, statuses, timestamp, type Order } from './model'
import './orders.css'

const types: Record<number, string> = { 1: '新购', 2: '续费', 3: '变更', 4: '流量包', 9: '充值' }
const commissionOptions = { 0: '待确认', 1: '有效', 3: '无效' }
type Action = 'paid' | 'cancel' | keyof typeof commissionOptions
type Change = { row: Order, action: Action }
type Dialog = 'filters' | 'assign' | { row: Order } | Change

function actionLabel(action: Action) {
    return window.adminI18n.t(action === 'paid' ? '已支付' : action === 'cancel' ? '取消' : commissionOptions[action])
}

function Status({ row, commission, choose }: { row: Order, commission?: boolean, choose: (change: Change) => void }) {
    const { t, rtl } = window.adminI18n
    const id = useId()
    const anchor = useRef<HTMLButtonElement>(null)
    const status = Number(commission ? row.commission_status : row.status)
    const label = (commission ? commissions : statuses)[status]
    const tone = (commission ? ['default', 'processing', 'success', 'error']
        : ['error', 'processing', 'default', 'success', 'default'])[status]
    const options: Action[] = commission ? [0, 1, 3] : ['paid', 'cancel']
    const editable = commission ? options.includes(status as Action) : status === 0
    return <>
        <span className={'ant-badge-status-dot ant-badge-status-' + tone} /> {t(label ?? '-')}{' '}
        {editable && <>
            <button type="button" ref={anchor} className="order-link ant-btn-link" popoverTarget={id}
                data-testid={commission ? 'commission-action' : 'order-action'}>
                {t('标记为 ')}<i className="fa fa-caret-down" aria-hidden="true" />
            </button>
            <div id={id} popover="auto" className="ant-dropdown-menu order-options"
                onToggle={event => {
                    if (event.newState !== 'open') return
                    const menu = event.currentTarget
                    const rect = anchor.current!.getBoundingClientRect()
                    const x = rtl ? rect.right - menu.offsetWidth : rect.left
                    const y = rect.bottom + menu.offsetHeight > innerHeight ? rect.top - menu.offsetHeight : rect.bottom
                    menu.style.left = Math.max(0, Math.min(x, innerWidth - menu.offsetWidth)) + 'px'
                    menu.style.top = Math.max(0, y) + 'px'
                    menu.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true })
                }}>
                {options.map(action => <button key={action} type="button" className="ant-dropdown-menu-item"
                    disabled={action === status} data-testid={'order-' + action}
                    onClick={event => {
                        event.currentTarget.parentElement?.hidePopover()
                        anchor.current?.focus({ preventScroll: true })
                        choose({ row, action })
                    }}>{actionLabel(action)}</button>)}
            </div>
        </>}
    </>
}

function Confirm({ change, unit, close }: { change: Change, unit: string, close: (reload: boolean) => void }) {
    const { row, action } = change
    const { t } = window.adminI18n
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const lock = useRef(false)
    const commission = typeof action === 'number'
    const title = action === 'cancel' ? tr('Cancel this order?', 'این سفارش لغو شود؟', '取消此订单？')
        : action === 'paid' ? tr('Mark as paid?', 'سفارش پرداخت‌شده ثبت شود؟', '标记为已支付？')
        : tr('Change commission status?', 'وضعیت کمیسیون تغییر کند؟', '更改佣金状态？')

    async function submit() {
        if (lock.current) return
        lock.current = true
        setBusy(true)
        try {
            const ok = await adminPost<boolean>('order/' + (commission ? 'update' : action), {
                trade_no: row.trade_no, ...(commission && { commission_status: action }),
            })
            if (ok !== true) throw new Error()
            close(true)
        } catch (reason) {
            setError(orderError(reason))
            setBusy(false)
        }
    }

    return <AdminModal kind="confirm" title={title} busy={busy} disabled={lock.current}
        onSubmit={submit} onClose={() => close(!!error)} danger={action === 'cancel'} submit={t('确定')}
        feedback={error && <div role="alert" className="ant-alert ant-alert-error">{error}</div>}>
        <p><bdi dir="ltr">{row.trade_no}</bdi> · <bdi dir="ltr">{amount(commission ? row.commission_balance : row.total_amount, unit)}</bdi></p>
        {commission && <strong>{actionLabel(action)}</strong>}
        {action === 'paid' && <div>{t(orderHint)}</div>}
        {action === 1 && <div>{t(commissionHint)}</div>}
    </AdminModal>
}

export function Orders() {
    const { t } = window.adminI18n
    const { unit, symbol } = useSiteCurrency()
    const fields = orderFields()
    const [filter] = useState(() => readFilters().filter(item => validFilter(item, fields)))
    const [pagination, setPagination] = useState({ current: 1, pageSize: 10 })
    const [result, setResult] = useState<{ data: Order[], total: number }>()
    const [failed, setFailed] = useState(false)
    const [dialog, setDialog] = useState<Dialog | null>(null)

    useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        adminList<Order>('order/fetch', { ...pagination, filter }, signal).then(list => {
            if (signal.aborted) return
            if (list.data.some(row => !row.id || typeof row.trade_no !== 'string' || !row.trade_no)) throw new Error()
            if (!list.data.length && pagination.current > 1) {
                setPagination({ ...pagination, current: 1 })
            } else setResult(list)
        }).catch(() => { if (!signal.aborted) setFailed(true) })
        return () => controller.abort()
    }, [pagination, filter])

    function reload(current = pagination.current, pageSize = pagination.pageSize) {
        setResult(undefined)
        setFailed(false)
        setPagination({ current, pageSize })
    }
    function close() { setDialog(null) }

    return <div className="block block-rounded orders">
        <div className="bg-white">
            <div className="plan-toolbar d-flex align-items-center">
                <button type="button" className={filter.length ? 'ant-btn ant-btn-primary' : 'ant-btn'}
                    data-testid="order-filter" onClick={() => setDialog('filters')}>
                    <i className="anticon" aria-hidden="true"><i className="fa fa-filter" /></i>
                    <span>{t(' 过滤器')}</span>
                </button>
                <button type="button" className="ant-btn" onClick={() => setDialog('assign')} data-testid="order-add">
                    <i className="anticon" aria-hidden="true"><i className="si si-plus" /></i>
                    <span>{t(' 添加订单')}</span>
                </button>
            </div>
            {failed ? <div role="alert" className="text-center p-4">
                <p>{t('请求失败')}</p>
                <button className="ant-btn" type="button" onClick={() => reload()}>{previewLabels().retry}</button>
            </div> : !result ? <div role="status" className="text-center p-4">
                <div className="spinner-grow text-primary" aria-hidden="true" />
                <span className="sr-only">{t('正在加载')}</span>
            </div> : <>
                <div className="ant-table">
                    <div className="ant-table-scroll">
                        <div className="ant-table-body" tabIndex={0} role="region" aria-label={t('订单管理')}>
                            <table aria-label={t('订单管理')}>
                                <thead className="ant-table-thead"><tr>
                                    <th scope="col">{t('# 订单号')}</th>
                                    <th scope="col">{t('类型')}</th>
                                    <th scope="col">{t('订阅计划')}</th>
                                    <th scope="col" className="text-center">{t('周期')}</th>
                                    <th scope="col" className="text-right">{t('支付金额')}</th>
                                    <th scope="col">{t('订单状态 ')}<i className="far fa-question-circle" title={t(orderHint)} aria-label={t(orderHint)} /></th>
                                    <th scope="col" className="text-right">{t('佣金金额')}</th>
                                    <th scope="col">{t('佣金状态 ')}<i className="far fa-question-circle" title={t(commissionHint)} aria-label={t(commissionHint)} /></th>
                                    <th scope="col" className="text-right">{t('创建时间')}</th>
                                </tr></thead>
                                <tbody className="ant-table-tbody">{result.data.map(row => {
                                    const hasCommission = ![0, 2].includes(Number(row.status)) && Number(row.commission_balance) > 0
                                    const trade = row.trade_no
                                    return <tr key={row.id} data-row-key={row.id}>
                                        <td><button className="order-link ant-btn-link" type="button" data-testid="order-detail"
                                            aria-label={trade} dir="ltr" onClick={() => setDialog({ row })}>
                                            {trade.slice(0, 3)}...{trade.slice(-3)}
                                        </button></td>
                                        <td>{t(types[row.type] ?? '-')}</td>
                                        <td><bdi>{row.plan_name}</bdi></td>
                                        <td className="text-center"><span className="ant-tag">{cycle(row.period)}</span></td>
                                        <td className="text-right"><bdi dir="ltr">{amount(row.total_amount, unit)}</bdi></td>
                                        <td><Status row={row} choose={setDialog} /></td>
                                        <td className="text-right"><bdi dir="ltr">{hasCommission ? amount(row.commission_balance, unit) : '-'}</bdi></td>
                                        <td>{hasCommission ? <Status row={row} commission choose={setDialog} /> : '-'}</td>
                                        <td className="text-right"><bdi dir="ltr">{timestamp(row.created_at)}</bdi></td>
                                    </tr>
                                })}</tbody>
                            </table>
                        </div>
                    </div>
                    {!result.total && <div role="status" className="ant-table-placeholder text-dark">{t('暂无数据')}</div>}
                </div>
                {!!result.total && <Pager compact {...pagination} total={result.total} onChange={reload} />}
            </>}
        </div>
        {dialog === 'filters' && <FilterDrawer fields={fields} applied={filter} onClose={close}
            onApply={next => { close(); goFiltered('/order', next) }} />}
        {dialog === 'assign' && <AssignOrder symbol={symbol} onClose={close} onAssigned={() => { close(); reload(1) }} />}
        {dialog && typeof dialog === 'object' && ('action' in dialog
            ? <Confirm change={dialog} unit={unit} close={refresh => { close(); if (refresh) reload() }} />
            : <OrderDetails row={dialog.row} unit={unit} onClose={close} />)}
    </div>
}
