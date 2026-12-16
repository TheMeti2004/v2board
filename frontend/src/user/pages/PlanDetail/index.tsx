import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { HttpError } from '../../../shared/http'
import { get, post } from '../../api'
import { rtl, t } from '../../i18n'
import { useAccount } from '../../layout/Account'
import { useSection } from '../../useSection'
import { labels, planContent } from '../Plans/content'
import { formatPrice, periodLabels, readPlan, type BillingPeriod } from '../Plans/model'
import { label } from './messages'
import {
  clearAttempt, discount, markAttempt, readAttempt, readConfig, readCoupon, readOrders, recoverTrade,
  rejection, validTrade, type Coupon,
} from './order'
import './detail.css'

type Confirmation = { change: boolean, cancelTrade?: string }
const confirmWidth = 416

export function PlanDetail({ planId }: { planId: number }) {
  const account = useAccount()
  const details = useSection('user/plan/fetch?id=' + planId, readPlan)
  const config = useSection('user/comm/config', readConfig)
  const orders = useSection('user/order/fetch', readOrders)
  const [selected, setSelected] = useState<BillingPeriod | undefined>(() =>
    new URLSearchParams(location.hash.split('?')[1]).get('period') === 'onetime_price' ? 'onetime_price' : undefined)
  const [code, setCode] = useState('')
  const [coupon, setCoupon] = useState<Coupon>()
  const [codeError, setCodeError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirm, setConfirm] = useState<Confirmation>()
  const [attempt, setAttempt] = useState(readAttempt)
  const [busy, setBusy] = useState<'coupon' | 'order'>()
  const request = useRef<AbortController | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)

  const plan = details.data
  // Never substitute a recurring charge if the selected one-time price disappeared.
  const period = selected ? plan?.periods.find(option => option.key === selected) : plan?.periods[0]
  const current = Number(account.plan_id) === planId
  const active = account.expired_at == null || account.expired_at * 1000 > Date.now()
  const change = !!account.plan_id && !current && active
  const restricted = !!coupon?.periods?.length && !coupon.periods.includes(period?.key)
  const couponError = restricted ? label('period') : codeError
  const locked = !!busy || !!attempt
  const unverified = !!code.trim() && (!coupon || !!couponError)
  const recovered = attempt && orders.data && recoverTrade(orders.data, attempt)

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (recovered) {
      clearAttempt()
      location.hash = '/order/' + recovered
    }
  }, [recovered])
  useLayoutEffect(() => {
    const element = dialog.current
    if (!element) return
    element.showModal()
    return () => element.close()
  }, [confirm])

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (request.current || locked || confirm) return
    setNotice('')
    setCoupon(undefined)
    if (!code.trim()) {
      setCodeError(t('required'))
      input.current?.focus()
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    request.current = controller
    setBusy('coupon')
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
        const canceled = await post('user/order/cancel', { trade_no: cancelTrade }, signal)
        if (signal.aborted) return
        if (canceled !== true) throw Error('Unconfirmed cancellation')
        latest = readOrders(await get('user/order/fetch', signal))
        if (signal.aborted) return
        if (latest.some(order => order.status < 2 || (order.trade === cancelTrade && order.status !== 2))) {
          throw Error('Order status changed')
        }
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
          setNotice(refused === 'pending' ? t('还有没支付的订单') : refused === 'sold' ? labels.sold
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

  const { symbol, currency } = config.data
  const reduction = discount(period.price, restricted ? undefined : coupon)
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
          <div className="d-flex align-items-center">
            <input type="text" className="form-control v2board-input-coupon p-0" dir="ltr" ref={input}
              data-testid="plan-coupon" placeholder={t('有优惠券？')} aria-label={t('有优惠券？')}
              aria-invalid={!!couponError} aria-describedby={couponError ? 'plan-coupon-error' : undefined}
              autoComplete="off" readOnly={locked} value={code} onChange={event => {
                setCode(event.target.value)
                setCoupon(undefined)
                setCodeError('')
                setNotice('')
              }} />
            <button type="submit" className="btn btn-primary flex-shrink-0" disabled={locked} data-testid="plan-apply">
              {busy === 'coupon' ? loading : <i className={'fa fa-fw fa-ticket-alt ' + (rtl ? 'ml-2' : 'mr-2')} aria-hidden="true" />}
              {t('验证')}
            </button>
          </div>
          {couponError && <div className="alert alert-danger mt-3 mb-0" id="plan-coupon-error"
            data-testid="plan-coupon-error" role="alert">{couponError}</div>}
        </form>
        <div className="block block-link-pop block-rounded px-3 py-3 bg-dark text-light">
          <h5 className="text-light mb-3">{t('订单总额')}</h5>
          <div className="row no-gutters pb-3 border-bottom border-secondary">
            <div className="col-8"><bdi>{plan.name}</bdi> x {t(periodLabels[period.key])}</div>
            <div className={'col-4 ' + (rtl ? 'text-left' : 'text-right')}><bdi dir="ltr">{symbol}{formatPrice(period.price)}</bdi></div>
          </div>
          {coupon && !restricted && <>
            <div className="pt-3 text-white-75">{rtl ? 'تخفیف' : t('折扣')}</div>
            <div className="row no-gutters py-3 border-bottom border-secondary" data-testid="plan-discount">
              <div className="col-8"><bdi>{coupon.name}</bdi></div>
              <div className={'col-4 ' + (rtl ? 'text-left' : 'text-right')}><bdi dir="ltr">-{symbol}{formatPrice(reduction)}</bdi></div>
            </div>
          </>}
          <div className="pt-3 text-white-75">{t('总计')} ({label('estimate')})</div>
          <h1 className="text-light mt-3 mb-3" data-testid="plan-total" aria-live="polite">
            <bdi dir="ltr">{symbol} {formatPrice(period.price - reduction)} {currency}</bdi>
          </h1>
          <button type="button" className="btn btn-block btn-primary" data-testid="plan-submit"
            disabled={locked || unverified} onClick={() => submit()}>
            {busy === 'order' ? loading : <span><i className="far fa-check-circle" aria-hidden="true" /> {t('下单')}</span>}
          </button>
          {(notice || attempt) && <div className="alert alert-warning mt-3 mb-0" role="alert">
            {attempt ? label('unknown') : notice} {myOrders}
            {attempt && <button type="button" className="ant-btn mt-2" data-testid="plan-recheck"
              onClick={orders.reload}>{label('check')}</button>}
          </div>}
        </div>
      </div>
    </div>
    {confirm && <dialog ref={dialog} className="ant-modal-wrap ant-modal-mask w-100 mw-100 mh-100 border-0 p-0 m-0"
      aria-label={t('注意')} aria-describedby="plan-warning" data-testid="plan-dialog" aria-busy={!!busy}
      onCancel={event => { event.preventDefault(); dismiss() }}>
      <div className="ant-modal ant-modal-confirm ant-modal-confirm-confirm" style={{ width: confirmWidth }}>
        <div className="ant-modal-content"><div className="ant-modal-body"><div className="ant-modal-confirm-body-wrapper">
          <div className="ant-modal-confirm-body">
            <span className="anticon" aria-hidden="true"><i className="fa fa-question-circle" /></span>
            <span className="ant-modal-confirm-title">{t('注意')}</span>
            <div id="plan-warning" className="ant-modal-confirm-content">
              {confirm.change && <div>{t('变更订阅会导致当前订阅被新订阅覆盖，请注意。')}</div>}
              {confirm.cancelTrade && <div>{t('你还有未完成的订单，购买前需要先进行取消，确定取消先前的订单吗？')}
                <div>{t('订单号')} <bdi dir="ltr">{confirm.cancelTrade}</bdi></div>
              </div>}
            </div>
          </div>
          <div className="ant-modal-confirm-btns">
            <button type="button" className="ant-btn" data-testid="plan-cancel" disabled={locked}
              onClick={dismiss}>{t(confirm.cancelTrade ? '返回我的订单' : '取消')}</button>
            <button type="button" className="ant-btn ant-btn-primary" data-testid="plan-confirm" disabled={locked}
              onClick={() => submit(confirm)}>{busy ? loading : t(confirm.cancelTrade ? '确定取消' : '确认')}</button>
          </div>
        </div></div></div>
      </div>
    </dialog>}
  </div>
}
