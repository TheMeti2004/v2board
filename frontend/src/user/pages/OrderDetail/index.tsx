import { useRef } from 'react'
import { showModal } from '../../../shared/dialog'
import { QRCodeSVG } from 'qrcode.react'
import { rtl, t } from '../../i18n'
import { formatMoney, formatPrice } from '../Plans/model'
import { cancelLabel, cancelWarning, label, orderPeriod, orderStatus } from './labels'
import { useOrder } from './useOrder'
import '../PlanDetail/detail.css'
import './detail.css'

const modalWidth = { cancel: 416, qr: 300 }
const qrSize = 248

export function OrderDetail({ tradeNo }: { tradeNo: string }) {
  const {
    order, config, failed, refresh, submit, method, methods, retryMethods, showCard, card,
    select, payment, fee, payable, locked, disabled, busy, notice, checkFailed, qr, overlay, setOverlay,
  } = useOrder(tradeNo)
  const reopen = useRef<HTMLButtonElement>(null)

  function dismiss() {
    if (busy) return
    setOverlay(undefined)
    if (overlay === 'qr') requestAnimationFrame(() => reopen.current?.focus())
  }

  const back = <a className="btn btn-link px-0" href="#/order" data-testid="order-back">
    {rtl ? 'بازگشت به سفارش‌ها' : t('返回我的订单')}
  </a>
  const check = <button type="button" className="ant-btn" onClick={refresh} disabled={!!busy}
    data-testid="order-check">{label('check')}</button>
  const spinner = <span className="spinner-border spinner-border-sm" role="status" aria-label={t('loading')} />
  if (failed) return <div className="content content-full">
    <div role="alert" className="alert alert-danger">{locked ? label('unknown') : t('error')} {check}</div>
    {back}
  </div>
  if (!order || !config || (payable && methods === undefined)) return <div className="content content-full">
    <div className="spinner-grow text-primary" role="status"><span className="sr-only">{t('loading')}</span></div>
  </div>

  const { symbol } = config
  const { status, deposit, amount } = order
  const pending = status === 0
  const completed = status === 3 || status === 4
  const period = orderPeriod(order.period)
  const statusText = orderStatus(status)
  const adjustments = [
    { key: 'discount', title: rtl ? 'مبلغ تخفیف' : t('优惠金额'), value: order.discount, sign: '−' },
    { key: 'surplus', title: rtl ? 'اعتبار اشتراک قبلی' : t('旧订阅折抵金额'), value: order.surplus, sign: '−' },
    { key: 'refund', title: rtl ? 'مبلغ بازگشتی' : t('退款金额'), value: order.refund, sign: '+' },
    { key: 'balance', title: rtl ? 'پرداخت از کیف پول' : t('余额支付'), value: order.balance, sign: '−' },
    { key: 'fee', title: rtl ? 'کارمزد پرداخت' : t('支付手续费'), value: fee, sign: '+' },
  ].filter(row => row.value > 0)
  const cardTitle = rtl ? 'اطلاعات کارت اعتباری' : t('填写信用卡支付信息')
  const warning = checkFailed || payment === 'unknown' ? label('unknown') : notice
  const total = <bdi dir="ltr">{formatMoney(amount + fee, config)}</bdi>
  const wallet = deposit && <>
    <div><span>{label('bonus')}</span><span><bdi dir="ltr">{symbol}{formatPrice(order.bonus)}</bdi></span></div>
    <div><span>{label('credit')}</span><span><bdi dir="ltr">{symbol}{formatPrice(order.credit)}</bdi></span></div>
  </>

  return <div className="content content-full user-purchase user-order-detail" data-testid="user-order-detail">
    <div className="row" id="cashier">
      <div className={pending ? 'col-md-8 col-sm-12' : 'col-12'}>
        {!pending && <div className="block block-rounded">
          <div className="block-content pt-0">
            <div className={'ant-result text-center py-4 ant-result-' +
              (completed ? 'success' : status === 2 ? 'warning' : 'info')} role="status">
              <div className="ant-result-icon" aria-hidden="true">
                <span className="anticon"><i className={'fa ' + (completed ? 'fa-check-circle' :
                  status === 2 ? 'fa-exclamation-circle' : 'fa-info-circle')} /></span>
              </div>
              <div className="ant-result-title" data-testid="order-status" data-status={status}>{statusText}</div>
              {status === 1 && <div className="ant-result-subtitle">
                {t('订单系统正在进行处理，请稍等1-3分钟。')}
                {checkFailed && <div role="alert" className="alert alert-warning mt-3">{t('unknown')} {check}</div>}
              </div>}
              {status === 3 && !deposit && <div className="ant-result-subtitle">
                {t('订单已支付并开通。')}
              </div>}
              {completed && <div className="ant-result-extra">
                <a className="btn btn-primary btn-sm btn-danger btn-rounded px-3" href={deposit ? '#/profile' : '#/knowledge'}>
                  <i className={'nav-main-link-icon si ' + (deposit ? 'si-user' : 'si-book-open') +
                    (rtl ? ' ml-1' : ' mr-1')} aria-hidden="true" />
                  {t(deposit ? '个人中心' : '查看使用教程')}
                </a>
              </div>}
            </div>
          </div>
        </div>}
        <div className="block block-rounded">
          <div className="block-header block-header-default">
            <h3 className="block-title v2board-trade-no">{rtl ? 'اطلاعات محصول' : t('商品信息')}</h3>
          </div>
          <div className="block-content pb-4">
            <div className="v2board-order-info">
              {(deposit || !pending || order.transfer === null) && <div>
                <span>{t('产品名称')}：</span><span><bdi>{deposit ? period : order.name}</bdi></span>
              </div>}
              {!deposit && !pending && <div><span>{rtl ? 'دوره' : t('类型/周期')}：</span><span>{period}</span></div>}
              {!deposit && order.transfer !== null && <div>
                <span>{rtl ? 'حجم بسته' : t('产品流量')}：</span><span><bdi dir="ltr">{order.transfer} GB</bdi></span>
              </div>}
              {!pending && wallet}
            </div>
          </div>
        </div>
        <div className="block block-rounded">
          <div className="block-header block-header-default flex-wrap">
            <h3 className="block-title">{rtl ? 'جزئیات سفارش' : t('订单信息')}{' '}
              {pending && <small role="status" data-testid="order-status" data-status={status}>{statusText}</small>}
            </h3>
            {pending && <div className="block-options">
              <button type="button" className="btn btn-primary btn-sm btn-danger btn-rounded px-3"
                disabled={!!busy || checkFailed || payment === 'unknown'} aria-haspopup="dialog" data-testid="order-cancel"
                onClick={() => setOverlay('cancel')}>{busy === 'cancel' ? spinner : cancelLabel()}</button>
            </div>}
          </div>
          <div className="block-content pb-4">
            <div className="v2board-order-info">
              <div><span>{t('订单号')}：</span><span><bdi dir="ltr">{order.tradeNo}</bdi></span></div>
              {pending && fee > 0 && <div>
                <span>{t('手续费前金额')}：</span><span><bdi dir="ltr">{formatMoney(amount, config)}</bdi></span>
              </div>}
              {adjustments.map(row => <div key={row.key}>
                <span>{row.title}：</span><span><bdi dir="ltr">{symbol}{formatPrice(row.value)}</bdi></span>
              </div>)}
              {!pending && <div><span>{t('订单金额')}：</span><span data-testid="order-amount">{total}</span></div>}
              <div><span>{t('创建时间')}：</span><span><bdi dir="ltr">{order.created}</bdi></span></div>
            </div>
          </div>
        </div>
        {payable && <div className="block block-rounded js-appear-enabled">
          <div className="block-header block-header-default">
            <h3 className="block-title" id="order-methods">{t('支付方式')}</h3>
          </div>
          <div className="block-content p-0" role="radiogroup" aria-labelledby="order-methods">
            {!methods?.length && <div className="p-3" role={methods ? 'status' : 'alert'}>
              {methods ? label('methods') : t('error')}{' '}
              <button type="button" className="btn btn-link p-0" onClick={retryMethods} disabled={!!busy}>{t('retry')}</button>
            </div>}
            {methods?.map(option => {
              const checked = method?.id === option.id
              return <label key={option.id} className={'v2board-select position-relative font-w400 mb-0 align-items-center' +
                (checked ? ' active border-primary' : '')}>
                <input type="radio" name="method" data-testid={'order-method-' + option.id}
                  checked={checked} value={option.id} disabled={!!busy || locked}
                  onChange={() => select(option.id)} />
                <span className="flex-grow-1">
                  <span className="v2board-select-radio ant-radio-wrapper" aria-hidden="true">
                    <span className={'ant-radio' + (checked ? ' ant-radio-checked' : '')}>
                      <span className="ant-radio-inner" />
                    </span>
                  </span>
                  <bdi>{option.name}</bdi>
                </span>
                {option.icon && <img className="order-icon" src={option.icon} referrerPolicy="no-referrer"
                  alt="" onError={event => { event.currentTarget.hidden = true }} />}
              </label>
            })}
          </div>
        </div>}
        {showCard && <>
          <h3 id="order-card-label" className="font-w300 mt-5 mb-3">{cardTitle}</h3>
          <div role="group" aria-labelledby="order-card-label" aria-busy={card.state === 'loading'} inert={!!busy}>
            {card.state === 'loading' && spinner}
            <div ref={card.container} dir="ltr" className="form-control h-auto" data-testid="order-stripe"
              hidden={card.state === 'loading' || card.state === 'failed'} />
            {card.state === 'invalid' && <div className="text-danger" role="alert">{t('请检查信用卡支付信息')}</div>}
            {card.state === 'failed' && <div className="alert alert-danger" role="alert">
              {t('error')} <button type="button" className="btn btn-link alert-link" onClick={card.retry}>{t('retry')}</button>
            </div>}
          </div>
          <div className="font-size-sm mt-3 mb-5">
            <i className="fa fa-user-shield text-success" aria-hidden="true" /> {label('privacy')}
          </div>
        </>}
      </div>
      {pending && <div className="col-md-4 col-sm-12">
        <div className="block block-link-pop block-rounded px-3 py-3 bg-dark text-light">
          <h5 className="text-light mb-3">{t('订单总额')}</h5>
          <div className="row no-gutters pb-3 border-bottom border-secondary">
            <div className="col-8">{deposit ? period : <><bdi>{order.name}</bdi> x {period}</>}</div>
            <div className={'col-4 ' + (rtl ? 'text-left' : 'text-right')}><bdi dir="ltr">{symbol}{formatPrice(order.price)}</bdi></div>
          </div>
          {deposit && <div className="order-credit pb-3 border-bottom border-secondary">{wallet}</div>}
          {adjustments.map(row => <div className="row no-gutters py-3 border-bottom border-secondary" key={row.key}>
            <div className="col-8 text-white-75">{row.title}</div>
            <div className={'col-4 ' + (rtl ? 'text-left' : 'text-right')} data-testid={'order-' + row.key}>
              <bdi dir="ltr">{row.sign} {symbol}{formatPrice(row.value)}</bdi>
            </div>
          </div>)}
          <div className="pt-3 text-white-75">{t('总计')}</div>
          <h1 className="text-light mt-3 mb-3" data-testid="order-amount" aria-live="polite">{total}</h1>
          <button type="button" className="btn btn-block btn-primary" data-testid="order-checkout"
            disabled={disabled} onClick={() => submit('checkout')}>
            {busy === 'checkout' ? spinner : checkFailed || payment === 'unknown' ? t('支付状态未知') : locked ? t('等待支付中') :
              <span><i className="far fa-check-circle" aria-hidden="true" /> {t('结账')}</span>}
          </button>
          {payable && !!methods?.length && !method && !locked && <div className="mt-3" role="status">{t('请选择支付方式')}</div>}
          {qr && !checkFailed && <button type="button" ref={reopen} className="btn btn-block btn-light"
            data-testid="order-qr-show" aria-haspopup="dialog" onClick={() => setOverlay('qr')}>{label('qr')}</button>}
          {(warning || locked) && <div className="alert alert-warning mt-3 mb-0" role={warning ? 'alert' : 'status'}>
            {warning || t('等待支付中')} <div className="mt-2">{check}</div>
          </div>}
        </div>
      </div>}
    </div>
    {back}
    {overlay && <dialog ref={showModal} className={'ant-modal-wrap ant-modal-mask w-100 mw-100 mh-100 border-0 p-0 m-0' +
      (overlay === 'qr' ? ' ant-modal-centered v2board-payment-qrcode' : '')}
      aria-label={overlay === 'qr' ? t('等待支付中') : cancelLabel()} aria-busy={!!busy}
      aria-describedby={overlay === 'cancel' ? 'order-cancel-warning' : undefined}
      onCancel={event => { event.preventDefault(); dismiss() }}
      onClick={event => { if (event.target === event.currentTarget) dismiss() }}>
      {overlay === 'qr' ? <div className="ant-modal" style={{ width: modalWidth.qr }}>
        <div className="ant-modal-content">
          <div className="ant-modal-body text-center" data-testid="order-qr">
            <QRCodeSVG value={qr} size={qrSize} title={t('等待支付中')} className="mw-100 h-auto" />
          </div>
          <div className="ant-modal-footer">
            <div className="text-center">{t('等待支付中')}{' '}
              <button type="button" className="ant-btn" onClick={dismiss}>{label('closeQr')}</button>
            </div>
          </div>
        </div>
      </div> : <div className="ant-modal ant-modal-confirm ant-modal-confirm-confirm" style={{ width: modalWidth.cancel }}>
        <div className="ant-modal-content"><div className="ant-modal-body"><div className="ant-modal-confirm-body-wrapper">
          <div className="ant-modal-confirm-body">
            <span className="anticon" aria-hidden="true"><i className="fa fa-exclamation-circle" /></span>
            <span className="ant-modal-confirm-title">{cancelLabel()}</span>
            <div className="ant-modal-confirm-content" id="order-cancel-warning">
              {cancelWarning()}
              <div>{t('订单号')} <bdi dir="ltr">{order.tradeNo}</bdi></div>
            </div>
          </div>
          <div className="ant-modal-confirm-btns">
            <button type="button" className="ant-btn" disabled={!!busy} onClick={dismiss} data-testid="order-cancel-dismiss">
              {t('保留订单')}
            </button>
            <button type="button" className="ant-btn ant-btn-primary" disabled={!!busy} data-testid="order-cancel-confirm"
              onClick={() => submit('cancel')}>{busy === 'cancel' ? spinner : cancelLabel()}</button>
          </div>
        </div></div></div>
      </div>}
    </dialog>}
  </div>
}
