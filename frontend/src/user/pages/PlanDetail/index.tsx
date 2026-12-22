import { useEffect, useRef, useState, type FormEvent } from 'react'
import { showModal } from '../../../shared/dialog'
import { HttpError } from '../../../shared/http'
import { get, post } from '../../api'
import { rtl, t } from '../../i18n'
import { useAccount } from '../../layout/Account'
import { useSection } from '../../useSection'
import { labels, planContent } from '../Plans/content'
import { formatMoney, formatPrice, periodLabels, readPlan, readPriceConfig, type BillingPeriod } from '../Plans/model'
import { label, pricing } from './messages'
import {
  clearAttempt, estimate, markAttempt, readAttempt, readCoupon, readOrders, recoverTrade,
  rejection, validTrade, type Coupon,
} from './order'
import './detail.css'

type Confirmation = { change: boolean, cancelTrade?: string }
const confirmWidth = 416

export function PlanDetail({ planId }: { planId: number }) {
  const account = useAccount()
  const details = useSection('user/plan/fetch?id=' + planId, readPlan)
  const config = useSection('user/comm/config', readPriceConfig)
  const orders = useSection('user/order/fetch', readOrders)
  const [selected, setSelected] = useState<BillingPeriod | undefined>(() =>
    new URLSearchParams(location.hash.split('?')[1]).get('period') === 'onetime_price' ? 'onetime_price' : undefined)
  const [code, setCode] = useState('')
  const [coupon, setCoupon] = useState<Coupon>()
  const [codeError, setCodeError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirm, setConfirm] = useState<Confirmation>()
  const [unconfirmedCancel, setUnconfirmedCancel] = useState<string>()
  const [attempt, setAttempt] = useState(readAttempt)
  const [busy, setBusy] = useState<'coupon' | 'order'>()
  const request = useRef<AbortController | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const plan = details.data
  // Never substitute a recurring charge if the selected one-time price disappeared.
  const period = selected ? plan?.periods.find(option => option.key === selected) : plan?.periods[0]
  const current = Number(account.plan_id) === planId
  const active = account.expired_at == null || account.expired_at * 1000 > Date.now()
  const change = !!account.plan_id && !current && active
  const restricted = !!coupon?.periods?.length && !coupon.periods.includes(period?.key)
  const couponError = restricted ? t('此优惠券不适用于当前周期') : codeError
  const cancelPending = !!unconfirmedCancel && !orders.data?.some(row => row.trade === unconfirmedCancel && row.status === 2)
  const locked = !!busy || !!attempt || cancelPending
  const unverified = !!code.trim() && (!coupon || !!couponError)
  const recovered = attempt && orders.data && recoverTrade(orders.data, attempt)

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (recovered) {
      clearAttempt()
      location.hash = '/order/' + recovered
    }
  }, [recovered])

  function editCoupon(value: string) {
    setCode(value)
    setCoupon(undefined)
    setCodeError('')
    setNotice('')
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (request.current || locked || confirm || coupon) return
    setNotice('')
    if (!code.trim()) {
      setCodeError(t('required'))
      input.current?.focus()
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    request.current = controller
    setBusy('coupon')
    setCode(code.trim())
    setCodeError('')
    try {
      const data = await post('user/coupon/check', { code: code.trim(), plan_id: planId }, signal)
      if (!signal.aborted) setCoupon(readCoupon(data, code.trim()))
    } catch (error) {
      if (signal.aborted) return
      setCodeError(error instanceof HttpError && error.serverMessage ? label('coupon') : t('error'))
      input.current?.focus()
    } finally {
      request.current = null
      if (!signal.aborted) setBusy(undefined)
    }
  }

  async function submit(approval?: Confirmation) {
    if (request.current || locked || unverified || !period || !plan || confirm !== approval) return
    const controller = new AbortController()
    const { signal } = controller
    request.current = controller
    setBusy('order')
    setNotice('')
    setUnconfirmedCancel(undefined)
    let redirecting = false
    try {
      // Check again after the confirmation as the previous order may already have been paid.
      let latest = readOrders(await get('user/order/fetch', signal))
      if (signal.aborted) return
      const pending = latest.filter(order => order.status === 0)
      if (latest.some(order => order.status === 1)) {
        setNotice(t('订单系统正在进行处理，请稍等1-3分钟。'))
        setConfirm(undefined)
        return
      }
      if (pending.length > 1 || (approval?.cancelTrade && approval.cancelTrade !== pending[0]?.trade)) {
        setNotice(t('unknown'))
        setConfirm(undefined)
        return
      }
      const cancelTrade = pending[0]?.trade
      if ((cancelTrade && !approval?.cancelTrade) || (change && !approval?.change)) {
        setConfirm({ change, cancelTrade })
        return
      }
      if (cancelTrade) {
        setUnconfirmedCancel(cancelTrade)
        const canceled = await post('user/order/cancel', { trade_no: cancelTrade }, signal)
        if (signal.aborted) return
        if (canceled !== true) throw Error('Unconfirmed cancellation')
        latest = readOrders(await get('user/order/fetch', signal))
        if (signal.aborted) return
        if (!latest.some(order => order.trade === cancelTrade && order.status === 2) ||
            latest.some(order => order.status < 2)) {
          throw Error('Order status changed')
        }
        setUnconfirmedCancel(undefined)
      }
      setConfirm(undefined)
      const marker = markAttempt(latest, plan.id, period.key, coupon)
      try {
        const trade = await post('user/order/save', {
          plan_id: plan.id, period: period.key, ...(coupon && { coupon_code: coupon.code }),
        }, signal)
        if (signal.aborted) return
        if (!validTrade(trade)) throw Error('Unconfirmed order')
        clearAttempt()
        redirecting = true
        location.hash = '/order/' + trade
      } catch (error) {
        if (signal.aborted) return
        const refused = rejection(error)
        if (!refused) {
          // Immediately reconcile against the server. On reload the same marker permits reads only.
          setAttempt(marker)
          orders.reload()
          return
        }
        clearAttempt()
        if (refused === 'coupon') {
          setCoupon(undefined)
          setCodeError(label('coupon'))
          input.current?.focus()
        } else {
          setNotice(refused === 'pending' ? t('还有没支付的订单') : refused === 'sold' ? t('已售罄')
            : refused === 'unavailable' ? labels.unavailable : t('error'))
        }
      }
    } catch {
      if (!signal.aborted) {
        setConfirm(undefined)
        setNotice(approval?.cancelTrade ? t('unknown') : t('error'))
      }
    } finally {
      if (!redirecting) {
        request.current = null
        if (!signal.aborted) setBusy(undefined)
      }
    }
  }

  function dismiss() {
    if (request.current) return
    setConfirm(undefined)
    if (confirm?.cancelTrade) location.hash = '/order'
  }

  const chooseAnother = <a href="#/plan" data-testid="plan-alternative" className="ant-btn ant-btn-primary mt-3">
    {t('选择其他订阅')}
  </a>
  const myOrders = <a className="alert-link" href="#/order" data-testid="plan-orders">{t('我的订单')}</a>
  if (details.failed || config.failed || orders.failed || (plan && plan.id !== planId)) {
    return <div className="content content-full">
      <div className="alert alert-danger" role="alert">
        {attempt ? label('unknown') : t('error')}{' '}
        <button type="button" className="ant-btn" data-testid="plan-recheck" onClick={() => {
          if (details.failed || plan?.id !== planId) details.reload()
          if (config.failed) config.reload()
          if (orders.failed || attempt) orders.reload()
        }}>{t('retry')}</button>{' '}{myOrders}
      </div>
      {chooseAnother}
    </div>
  }
  if (!plan || !config.data || !orders.data || recovered) return <div className="content content-full">
    <div className="spinner-grow text-primary" role="status"><span className="sr-only">{t('loading')}</span></div>
  </div>
  const renewalBlocked = current && !plan.renew
  const hidden = !plan.listed && (!current || !active || !!account.banned || account.transfer_enable === 0)
  if (renewalBlocked || hidden || !period) return <div className="content content-full" data-testid="user-plan-detail">
    <div className="row"><div className="col-12"><div className="block block-rounded">
      <div className="block-content"><div className="ant-result ant-result-info" role="status">
        <div className="ant-result-icon"><span className="anticon" aria-hidden="true"><i className="fa fa-info-circle" /></span></div>
        <div className="ant-result-title">{renewalBlocked ? t('该订阅无法续费，仅允许新用户购买') : labels.unavailable}</div>
        <div className="ant-result-subtitle">{chooseAnother}</div>
      </div></div>
    </div></div></div>
  </div>

  const { symbol } = config.data
  const applied = restricted ? undefined : coupon
  const quote = estimate(period.price, applied, account, orders.data)
  const loading = <span className="spinner-border spinner-border-sm" role="status" aria-label={t('loading')} />
  return <div className="content content-full user-purchase user-plan-detail" data-testid="user-plan-detail">
    <div className="row" id="cashier">
      <div className="col-md-8 col-sm-12">
        <div className="block block-link-pop block-rounded py-3 bg-white">
          <h4 className="mb-0 px-3"><bdi>{plan.name}</bdi></h4>
          {planContent(plan.content, true)}
        </div>
        <div className="block block-rounded js-appear-enabled">
          <div className="block-header block-header-default">
            <h3 className="block-title" id="plan-cycles">{t('付款周期')}</h3>
            <div className="block-options" />
          </div>
          <div className="block-content p-0" role="radiogroup" aria-labelledby="plan-cycles">
            {plan.periods.map(option => {
              const checked = option.key === period.key
              return <label key={option.key} className={'v2board-select position-relative font-w400 mb-0' +
                (checked ? ' active border-primary' : '')}>
                <input type="radio" name="period" data-testid={'period-' + option.key}
                  value={option.key} checked={checked} disabled={locked}
                  onChange={() => { setSelected(option.key); setNotice('') }} />
                <span className="flex-grow-1">
                  <span className="v2board-select-radio ant-radio-wrapper" aria-hidden="true">
                    <span className={'ant-radio' + (checked ? ' ant-radio-checked' : '')}>
                      <span className="ant-radio-inner" />
                    </span>
                  </span>
                  {t(periodLabels[option.key])}
                </span>
                <bdi className="price" dir="ltr">{symbol}{formatPrice(option.price)}</bdi>
              </label>
            })}
          </div>
        </div>
      </div>
      <div className="col-md-4 col-sm-12">
        <form className="block block-link-pop block-rounded px-3 py-3 mb-2 bg-dark text-light"
          method="post" onSubmit={verify} noValidate>
          <div className="coupon-controls">
            <input type="text" className="form-control v2board-input-coupon p-0" dir="ltr" ref={input}
              data-testid="plan-coupon" placeholder={t('有优惠券？')} aria-label={t('优惠码')}
              aria-invalid={!!couponError} aria-describedby={couponError ? 'plan-coupon-error' : code.trim() ? 'coupon-hint' : undefined}
              autoComplete="off" autoCapitalize="none" spellCheck={false}
              readOnly={locked} value={code} onChange={event => editCoupon(event.target.value)} />
            {coupon ? <button type="button" className="btn btn-primary" disabled={locked} data-testid="plan-remove"
              onClick={() => { editCoupon(''); input.current?.focus() }}>{t('移除优惠券')}</button>
            : <button type="submit" className="btn btn-primary" disabled={locked} data-testid="plan-apply">
              {busy === 'coupon' ? loading : <i className={'fa fa-fw fa-ticket-alt ' + (rtl ? 'ml-2' : 'mr-2')} aria-hidden="true" />}
              {t('验证')}
            </button>}
          </div>
          {!couponError && !!code.trim() && <div className="coupon-hint" id="coupon-hint" role="status">
            {busy === 'coupon' ? t('loading') : t(coupon ? '优惠券已应用' : '请先验证优惠码')}
          </div>}
          {couponError && <div className="alert alert-danger mt-3 mb-0" id="plan-coupon-error"
            data-testid="plan-coupon-error" role="alert">{couponError}</div>}
        </form>
        <div className="block block-link-pop block-rounded px-3 py-3 bg-dark text-light">
          <h5 className="text-light mb-3">{t('订单总额')}</h5>
          <div className="row no-gutters pb-3 border-bottom border-secondary">
            <div className="col-8"><bdi>{plan.name}</bdi> x {t(periodLabels[period.key])}</div>
            <div className={'col-4 ' + (rtl ? 'text-left' : 'text-right')}><bdi dir="ltr">{symbol}{formatPrice(period.price)}</bdi></div>
          </div>
          {(applied || quote.member > 0) && <>
            <div className="pt-3 text-white-75">{rtl ? 'تخفیف' : t('折扣')}</div>
            <div className="row no-gutters py-3 border-bottom border-secondary" data-testid="plan-discount">
              <div className="col-8">
                {applied && <bdi>{applied.name}</bdi>}
                {quote.member > 0 && <div data-testid="plan-member">{pricing.member} <bdi dir="ltr">{quote.member}%</bdi></div>}
              </div>
              <div className={'col-4 ' + (rtl ? 'text-left' : 'text-right')}><bdi dir="ltr">-{symbol}{formatPrice(quote.discount)}</bdi></div>
            </div>
          </>}
          {quote.wallet > 0 && <div className="row no-gutters py-3 border-bottom border-secondary" data-testid="plan-wallet">
            <div className="col-8">{rtl ? 'پرداخت از کیف پول' : t('余额支付')}</div>
            <div className={'col-4 ' + (rtl ? 'text-left' : 'text-right')}><bdi dir="ltr">-{symbol}{formatPrice(quote.wallet)}</bdi></div>
          </div>}
          <div className="pt-3 text-white-75">{t('总计')} ({t('预估')})</div>
          <h1 className="text-light mt-3 mb-3" data-testid="plan-total" aria-live="polite">
            <bdi dir="ltr">{formatMoney(quote.due, config.data)}</bdi>
          </h1>
          {quote.refund > 0 && <p className="text-white-75" data-testid="plan-refund">{pricing.refund}</p>}
          {change && <p className="text-white-75">{pricing.adjustment}</p>}
          <button type="button" className="btn btn-block btn-primary" data-testid="plan-submit"
            disabled={locked || unverified} onClick={() => submit()}>
            {busy === 'order' ? loading : <span><i className="far fa-check-circle" aria-hidden="true" /> {t('下单')}</span>}
          </button>
          {(notice || attempt || (unconfirmedCancel && !busy)) && <div className="alert alert-warning mt-3 mb-0" role="alert">
            {attempt ? label('unknown') : cancelPending ? t('取消状态未知') :
              unconfirmedCancel ? t('上一订单已取消') : notice} {myOrders}
            {(attempt || cancelPending) && <button type="button" className="ant-btn mt-2" data-testid="plan-recheck"
              onClick={() => { setNotice(''); orders.reload() }}>{label('check')}</button>}
          </div>}
        </div>
      </div>
    </div>
    {confirm && <dialog ref={showModal} className="ant-modal-wrap ant-modal-mask w-100 mw-100 mh-100 border-0 p-0 m-0"
      aria-labelledby="plan-confirm-title" aria-describedby="plan-warning" data-testid="plan-dialog" aria-busy={!!busy}
      onCancel={event => { event.preventDefault(); dismiss() }}>
      <div className="ant-modal ant-modal-confirm ant-modal-confirm-confirm" style={{ width: confirmWidth }}>
        <div className="ant-modal-content"><div className="ant-modal-body"><div className="ant-modal-confirm-body-wrapper">
          <div className="ant-modal-confirm-body">
            <span className="anticon" aria-hidden="true"><i className="fa fa-question-circle" /></span>
            <span className="ant-modal-confirm-title" id="plan-confirm-title">
              {t(confirm.cancelTrade ? '还有没支付的订单' : '注意')}
            </span>
            <div id="plan-warning" className="ant-modal-confirm-content">
              {confirm.change && <div>{t('变更订阅会导致当前订阅被新订阅覆盖，请注意。')}</div>}
              {confirm.cancelTrade && <div>{t('你还有未完成的订单，购买前需要先进行取消，确定取消先前的订单吗？')}
                <div className="previous-order-number">{t('订单号')} <bdi dir="ltr">{confirm.cancelTrade}</bdi></div>
              </div>}
            </div>
          </div>
          <div className="ant-modal-confirm-btns">
            <button type="button" className="ant-btn" data-testid="plan-cancel" disabled={locked}
              onClick={dismiss}>{t(confirm.cancelTrade ? '返回我的订单' : '取消')}</button>
            <button type="button" className="ant-btn ant-btn-primary" data-testid="plan-confirm" disabled={locked}
              onClick={() => submit(confirm)}>{busy ? loading : t(confirm.cancelTrade ? '取消上一订单并继续' : '确认')}</button>
          </div>
        </div></div></div>
      </div>
    </dialog>}
  </div>
}
