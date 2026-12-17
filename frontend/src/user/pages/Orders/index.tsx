import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { showModal } from '../../../shared/dialog'
import { EmptyState } from '../../../shared/EmptyState'
import { post } from '../../api'
import { rtl, t } from '../../i18n'
import { useSection } from '../../useSection'
import { cancelLabel, cancelWarning, orderPeriod, orderStatus } from '../OrderDetail/labels'
import { integer, readStatus } from '../OrderDetail/model'
import { label } from '../PlanDetail/messages'
import { validTrade } from '../PlanDetail/order'
import { formatMoney, readPriceConfig } from '../Plans/model'
import { orderTime } from './time'
import './orders.css'

const narrow = window.matchMedia('(max-width: 767.98px)')
function subscribeWidth(notify: () => void) {
  narrow.addEventListener('change', notify)
  return () => narrow.removeEventListener('change', notify)
}

function readRows(value: unknown) {
  if (!Array.isArray(value)) throw Error('Invalid orders')
  const seen = new Set<string>()
  return value.map(row => {
    const trade = row?.trade_no
    if (!validTrade(trade) || seen.has(trade) || typeof row.period !== 'string' || !row.period) {
      throw Error('Invalid order')
    }
    seen.add(trade)
    const period = orderPeriod(row.period)
    const status = readStatus(row.status)
    const created = integer(row.created_at)
    // The list endpoint omits the plan for top-ups and deleted plans.
    const plan = typeof row.plan?.name === 'string' && row.plan.name.trim() ? row.plan.name : undefined
    return {
      trade, period, status,
      name: row.period === 'deposit' || row.period === 'reset_price' ? period : plan ?? period,
      // Pending orders have no selected checkout method in the list.
      amount: Math.max(0, integer(row.total_amount)) + (status === 0 ? 0 : integer(row.handling_amount ?? 0)),
      date: orderTime(created, false), timestamp: orderTime(created),
    }
  })
}

const badges = ['error', 'processing', 'default', 'success', 'default']
function statusBadge(status: number) {
  return <>
    <span className={'ant-badge ant-badge-status ' + (rtl ? 'ml-2' : 'mr-2')} aria-hidden="true">
      <span className={'ant-badge-status-dot ant-badge-status-' + badges[status]} />
    </span>
    {orderStatus(status)}
  </>
}

export function Orders() {
  const orders = useSection('user/order/fetch', readRows)
  const config = useSection('user/comm/config', readPriceConfig)
  const { reload } = orders
  const failed = orders.failed || config.failed
  const data = config.data && orders.data
  const money = (amount: number) => config.data && <bdi dir="ltr">{formatMoney(amount, config.data)}</bdi>
  const mobile = useSyncExternalStore(subscribeWidth, () => narrow.matches || /mobile/i.test(navigator.userAgent))
  const [selected, setSelected] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [review, setReview] = useState<{trade: string, acknowledged: boolean}>()
  const pending = useRef<AbortController | null>(null)
  const details = useRef<HTMLAnchorElement>(null)
  const retry = useRef<HTMLButtonElement>(null)
  const loading = !data && !failed
  const unresolved = review && data && data.find(row => row.trade === review.trade)?.status !== 2

  useEffect(() => () => pending.current?.abort(), [])
  useLayoutEffect(() => {
    if (review && !loading) (retry.current ?? details.current)?.focus()
  }, [review, loading])

  function dismiss() {
    if (!pending.current) setSelected(undefined)
  }

  async function cancel() {
    if (pending.current || !selected || !data?.some(row => row.trade === selected && row.status === 0)) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    let acknowledged = false
    try {
      acknowledged = await post('user/order/cancel', { trade_no: selected }, controller.signal) === true
    } catch {
      // The response can be lost after the wallet refund. Only read the list again.
    } finally {
      pending.current = null
      if (!controller.signal.aborted) {
        setBusy(false)
        setSelected(undefined)
        setReview({ trade: selected, acknowledged })
        reload()
      }
    }
  }

  return <div className="content content-full user-orders" data-testid={data ? 'user-orders' : undefined}>
    {unresolved && <div role="alert" className="alert alert-warning">
      {review.acknowledged ? t('error') : t('unknown')} <bdi dir="ltr">{review.trade}</bdi>{' '}
      <button type="button" ref={retry} className="btn btn-link alert-link" data-testid="order-recheck"
        onClick={() => { setReview(undefined); reload() }}>{label('check')}</button>
    </div>}
    <div className={'block block-rounded' + (loading ? ' block-mode-loading' : '')} aria-busy={loading}>
      <div className="bg-white">
        {failed ? <div className="alert alert-danger" role="alert">
          {t('error')} <button type="button" ref={retry} className="btn btn-link alert-link" onClick={() => {
            if (orders.failed) reload()
            if (config.failed) config.reload()
          }}>{t('retry')}</button>
        </div> : mobile ? <div className="am-list">
          <div className="am-list-body">
            {data?.map(row => <div key={row.trade}>
              <a className="am-list-item am-list-item-middle" data-testid="order-view"
                href={'#/order/' + row.trade} ref={review?.trade === row.trade ? details : undefined}>
                <div className="am-list-line am-list-line-multiple am-list-line-wrap">
                  <div className="am-list-content">
                    <bdi>{row.name}</bdi> <span className="sr-only"><bdi dir="ltr">{row.trade}</bdi></span>
                    <div className="am-list-brief"><bdi dir="ltr">{row.timestamp}</bdi></div>
                  </div>
                  <div className="am-list-extra">
                    <div>{money(row.amount)}</div>
                    <div>{statusBadge(row.status)}</div>
                  </div>
                  <div className="am-list-arrow am-list-arrow-horizontal" aria-hidden="true" />
                </div>
              </a>
            </div>)}
          </div>
        </div> : <div className="ant-table">
          <div className="ant-table-scroll">
            <div className="ant-table-body overflow-auto" role="region" aria-label={t('我的订单')} tabIndex={loading ? -1 : 0}>
              <table aria-label={t('我的订单')}>
                <thead className="ant-table-thead">
                  <tr>
                    <th scope="col">{t('# 订单号')}</th>
                    <th scope="col" className="text-center">{rtl ? 'دوره' : t('周期')}</th>
                    <th scope="col">{rtl ? 'مبلغ سفارش' : t('订单金额')}</th>
                    <th scope="col">{t('订单状态')}</th>
                    <th scope="col">{t('创建时间')}</th>
                    <th scope="col">{t('操作')}</th>
                  </tr>
                </thead>
                <tbody className="ant-table-tbody">
                  {data?.map(row => <tr key={row.trade} className="ant-table-row bg-white">
                    <td><a href={'#/order/' + row.trade}><bdi dir="ltr">{row.trade}</bdi></a></td>
                    <td className="text-center"><span className="ant-tag">{row.period}</span></td>
                    <td>{money(row.amount)}</td>
                    <td>{statusBadge(row.status)}</td>
                    <td><bdi dir="ltr">{row.date}</bdi></td>
                    <td>
                      <a href={'#/order/' + row.trade} data-testid="order-view" ref={review?.trade === row.trade ? details : undefined}>
                        {t('查看详情')}<span className="sr-only"> <bdi dir="ltr">{row.trade}</bdi></span>
                      </a>
                      <span className="ant-divider ant-divider-vertical" aria-hidden="true" />
                      <button type="button" className="btn-link p-0 border-0 bg-transparent" data-testid="order-cancel"
                        disabled={row.status !== 0 || busy || review?.trade === row.trade} aria-haspopup="dialog"
                        onClick={() => setSelected(row.trade)}>
                        {rtl ? cancelLabel() : t('取消')}<span className="sr-only"> <bdi dir="ltr">{row.trade}</bdi></span>
                      </button>
                    </td>
                  </tr>)}
                </tbody>
              </table>
            </div>
          </div>
        </div>}
        {loading && <span className={mobile ? 'd-block p-3 text-center' : 'sr-only'} role="status">{t('loading')}</span>}
        {data?.length === 0 && <EmptyState label={t('empty')} />}
      </div>
    </div>
    {selected && <dialog ref={showModal} className="ant-modal-wrap ant-modal-mask w-100 mw-100 mh-100 border-0 p-0 m-0"
      aria-labelledby="order-cancel-title" aria-describedby="order-cancel-warning" aria-busy={busy}
      onCancel={event => { event.preventDefault(); dismiss() }}>
      <div className="ant-modal ant-modal-confirm ant-modal-confirm-confirm">
        <div className="ant-modal-content"><div className="ant-modal-body"><div className="ant-modal-confirm-body-wrapper">
          <div className="ant-modal-confirm-body">
            <span className="anticon" aria-hidden="true"><i className="fa fa-question-circle" /></span>
            <span className="ant-modal-confirm-title" id="order-cancel-title">{cancelLabel()}</span>
            <div className="ant-modal-confirm-content" id="order-cancel-warning">
              {cancelWarning()}
              <div>{t('订单号')} <bdi dir="ltr">{selected}</bdi></div>
            </div>
          </div>
          <div className="ant-modal-confirm-btns">
            <button type="button" className="ant-btn" onClick={dismiss} disabled={busy} data-testid="order-cancel-dismiss">
              {t('保留订单')}
            </button>
            <button type="button" className="ant-btn ant-btn-primary" onClick={cancel} disabled={busy} data-testid="order-cancel-confirm">
              {busy ? <span className="spinner-border spinner-border-sm" role="status" aria-label={t('loading')} /> : cancelLabel()}
            </button>
          </div>
        </div></div></div>
      </div>
    </dialog>}
  </div>
}
