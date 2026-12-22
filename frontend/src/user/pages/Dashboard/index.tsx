import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { showModal } from '../../../shared/dialog'
import { QRCodeSVG } from 'qrcode.react'
import { HttpError } from '../../../shared/http'
import { post } from '../../api'
import { t } from '../../i18n'
import { actions, clients, noticeBody } from './content'
import { bytes } from '../../format'
import { useSection } from '../../useSection'
import { readCurrency, readNotices, readStats, readSubscription } from './model'
import './dashboard.css'

type Action = 'reset' | 'period'
type Overlay = Action | 'quick' | 'qr' | ReturnType<typeof readNotices>[number]

function readError(label: string, reload: () => void) {
  return <div role="alert" className="alert alert-danger">
    {label} · {t('error')}{' '}
    <button className="alert-link dashboard-inline" onClick={reload}>{t('retry')}</button>
  </div>
}

export function Dashboard() {
  const subscription = useSection('user/getSubscribe', readSubscription)
  const stats = useSection('user/getStat', readStats)
  const notices = useSection('user/notice/fetch', readNotices)
  const currency = useSection('user/comm/config', readCurrency)
  const [slide, setSlide] = useState(0)
  const [paused, setPaused] = useState(false)
  const [overlay, setOverlay] = useState<Overlay | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const alternative = useRef<HTMLAnchorElement>(null)
  const qrButton = useRef<HTMLButtonElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const pending = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<'success' | 'error' | Action | null>(null)
  const [copyStatus, setCopyStatus] = useState('')

  const notice = notices.data?.[slide]
  const plan = subscription.data?.plan
  const url = subscription.data?.url
  const expired = plan?.expires != null && plan.expires * 1000 < Date.now()
  const renew = plan?.renew && (plan.listed || !expired)
  const planRoute = renew ? '#/plan/' + plan.id : '#/plan'
  const planLabel = t(renew ? '续费订阅' : '购买订阅')
  const highUsage = plan && plan.rate >= 80 && !expired
  const canReset = highUsage && plan.resetPrice > 0
  const canStart = highUsage && plan.total > 0 && plan.used >= plan.total && plan.allowNewPeriod &&
    plan.expires !== null && plan.resetDay !== null
  const uncertain = result === 'reset' || result === 'period'
  const confirming = overlay === 'reset' || overlay === 'period'
  const quick = overlay === 'quick'
  const mobile = /mobile/i.test(navigator.userAgent)
  const title = overlay === 'reset' ? t('确定重置当前已用流量？') : overlay === 'period' ? actions.question
    : quick ? t('一键订阅') : overlay === 'qr' ? t('扫描二维码订阅') : overlay?.title

  useEffect(() => {
    const popup = notices.data?.find(item => item.popup)
    if (popup) setOverlay(current => current ?? popup)
  }, [notices.data])

  useEffect(() => {
    const length = notices.data?.length ?? 0
    if (length < 2 || paused || overlay) return
    const timer = window.setInterval(() => setSlide(previous => (previous + 1) % length), 3000)
    return () => window.clearInterval(timer)
  }, [notices.data, paused, overlay])


  useEffect(() => () => pending.current?.abort(), [])

  function open(next: Overlay, trigger: HTMLElement) {
    opener.current = trigger
    setOverlay(next)
  }

  useLayoutEffect(() => {
    if (overlay === 'qr') closeButton.current?.focus()
    if (!overlay && opener.current) {
      const previous = opener.current
      opener.current = null
      if (previous.isConnected && !previous.matches(':disabled')) previous.focus()
      else alternative.current?.focus()
    }
  }, [overlay])

  function dismiss() {
    if (!pending.current) setOverlay(overlay === 'qr' ? 'quick' : null)
    if (overlay === 'qr') requestAnimationFrame(() => qrButton.current?.focus())
  }

  async function confirmAction() {
    if (!confirming || pending.current || uncertain || !plan || (overlay === 'reset' ? !canReset : !canStart)) return
    const controller = new AbortController()
    pending.current = controller
    const { signal } = controller
    setBusy(true)
    setResult(null)
    try {
      if (overlay === 'reset') {
        const order = await post<unknown>('user/order/save', { period: 'reset_price', plan_id: plan.id }, signal)
        if (signal.aborted) return
        if (typeof order !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(order) ||
            /^(null|undefined|true|false|error|success|0)$/i.test(order)) throw Error('Invalid order number')
        location.hash = '#/order/' + order
      } else {
        const response = await post<unknown>('user/newPeriod', {}, signal)
        if (signal.aborted) return
        if (response !== true) throw Error('Unconfirmed change')
        setResult('success')
        subscription.reload()
      }
    } catch (reason) {
      // A timeout or malformed response might follow a successful write. Don't submit again.
      if (!signal.aborted) setResult(reason instanceof HttpError && [400, 409, 422].includes(reason.status) ? 'error' : overlay)
    } finally {
      pending.current = null
      if (!signal.aborted) {
        setBusy(false)
        setOverlay(null)
      }
    }
  }

  async function copySubscription() {
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      setCopyStatus('复制成功')
    } catch {
      setCopyStatus('error')
    }
  }

  const announcement = notice && <a className="block block-rounded bg-image mb-0 v2board-bg-pixels"
    style={notice.image ? { backgroundImage: 'url(' + JSON.stringify(notice.image) + ')', backgroundSize: 'cover' } : undefined}
    href="#/dashboard" role="button" aria-haspopup="dialog" data-testid="dashboard-notice"
    onClick={event => { event.preventDefault(); open(notice, event.currentTarget) }}
    onKeyDown={event => { if (event.key === ' ') { event.preventDefault(); open(notice, event.currentTarget) } }}>
    <div className="block-content bg-black-50">
      <div className="mb-5 mb-sm-7 d-sm-flex justify-content-sm-between align-items-sm-center">
        <p><span className="badge badge-danger p-2 text-uppercase">{t('公告')}</span></p>
      </div>
      <p className="font-size-lg text-white mb-1">{notice.title}</p>
      <p className="font-w600 text-white-75"><bdi dir="ltr">{notice.date}</bdi></p>
    </div>
  </a>

  return <div className="content content-full user-dashboard" data-testid="dashboard">
    {stats.failed && readError(t('我的订单') + ' / ' + t('我的工单'), stats.reload)}
    {!!stats.data?.orders && <div className="alert alert-danger" role="alert" data-testid="dashboard-order">
      <p className="mb-0">{t('还有没支付的订单')} <a className="alert-link" href="#/order">{t('立即支付')}</a></p>
    </div>}
    {!!stats.data?.tickets && <div className="alert alert-warning" role="alert" data-testid="dashboard-ticket">
      <p className="mb-0"><strong>{stats.data.tickets}</strong> {t('条工单正在处理中')} <a className="alert-link" href="#/ticket">{t('立即查看')}</a></p>
    </div>}
    {highUsage && plan.rate < 100 && <div className="alert alert-info" role="alert">
      <p className="mb-0">{t('当前已使用流量达{rate}%', { rate: plan.rate })}{' '}
        {canReset && <button className="dashboard-inline text-primary" disabled={busy || uncertain}
          data-testid="dashboard-reset-alert" aria-haspopup="dialog" onClick={event => open('reset', event.currentTarget)}><strong>{actions.reset}</strong></button>}
      </p>
    </div>}
    {notices.failed && readError(t('公告'), notices.reload)}
    {notice && <div className="row mb-3 mb-md-0"><div className="col-12 mb-sm-4">
      {notices.data && notices.data.length > 1 ?
        <div className="ant-carousel position-relative" onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
          {announcement}
          <ul className="slick-dots slick-dots-bottom">
            {notices.data.map((item, index) => <li key={item.id} className={index === slide ? 'slick-active' : ''}>
              <button onClick={() => setSlide(index)} aria-label={item.title} aria-current={index === slide} />
            </li>)}
          </ul>
        </div> : announcement}
    </div></div>}
    <div className="row mb-3 mb-md-0"><div className="col-xl-12">
      <div className="block block-rounded js-appear-enabled" data-testid="dashboard-subscription">
        <div className="block-header block-header-default"><h3 className="block-title">{t('我的订阅')}</h3></div>
        <div className="block-content">
          {result === 'success' && <div role="status" className="alert alert-success">{actions.success}</div>}
          {result === 'error' && <div role="alert" className="alert alert-danger">{t('error')}</div>}
          {uncertain && <div className="alert alert-warning" role="alert" data-testid="dashboard-unknown">
            {t('unknown')}{' '}
            {result === 'reset' ? <a href="#/order" className="alert-link">{t('我的订单')}</a> :
              <button className="alert-link dashboard-inline" onClick={() => { setResult(null); subscription.reload() }}>{t('查看订阅')}</button>}
          </div>}
          {currency.failed && readError(t('流量重置包'), currency.reload)}
          {subscription.failed ? readError(t('我的订阅'), subscription.reload) : !subscription.data ?
            <div className="font-size-h3 mb-3" role="status" aria-label={t('loading')}><span className="spinner-border" /></div>
            : !plan ? <a href="#/plan" data-testid="dashboard-purchase">
              <div className="text-center">
                <div><i className="fa fa-plus fa-2x" aria-hidden="true" /></div>
                <div className="font-size-sm text-uppercase text-muted pt-2 pb-3">{t('购买订阅')}</div>
              </div>
            </a> : <div className="justify-content-md-between align-items-md-center">
              <h3 className="h4 mb-3">{plan.name}</h3>
              <p className="font-size-sm text-muted" data-testid="dashboard-expiry">
                {plan.expires === null ? t('该订阅长期有效') : expired ? <span className="font-w600 text-danger">{t('已过期')}</span> :
                  <span>{t('于 {date} 到期，距离到期还有 {day} 天。', {
                    date: plan.date, day: ((plan.expires - Math.floor(Date.now() / 1000)) / 86400).toFixed(0),
                  })}{plan.resetDay === null ? '' : plan.resetDay === 0 ? t('已用流量已在今日重置')
                      : t('已用流量将在 {reset_day} 日后重置', { reset_day: plan.resetDay })}</span>}
              </p>
              <div className="progress mb-1">
                <div className={'progress-bar progress-bar-striped progress-bar-animated bg-' +
                  (plan.rate >= 100 ? 'danger' : plan.rate >= 80 ? 'warning' : 'success')}
                  role="progressbar" aria-label={t('流量明细')} aria-valuenow={Math.min(plan.rate, 100)}
                  style={{ width: Math.min(plan.percentage, 100) + '%' }} />
              </div>
              <p className="font-size-sm font-w600 mb-3" data-testid="dashboard-usage">
                <span className="font-w700">{t('已用 {used} / 总计 {total}', { used: bytes(plan.used), total: bytes(plan.total) })}</span>{' '}
                <span className="font-w700">{t('在线设备 {alive_ip}/{device_limit}', { alive_ip: plan.online, device_limit: plan.limit })}</span>
              </p>
              {canReset && <div className="mb-4"><button className="ant-btn ant-btn-primary" data-testid="dashboard-reset"
                disabled={busy || uncertain} aria-haspopup="dialog" onClick={event => open('reset', event.currentTarget)}>{actions.reset}</button></div>}
              {canStart && <div className="mb-4"><button className="ant-btn ant-btn-primary" data-testid="dashboard-new-period"
                disabled={busy || uncertain} aria-haspopup="dialog" onClick={event => open('period', event.currentTarget)}>{actions.period}</button></div>}
              {expired && <div className="mb-4"><a className="ant-btn ant-btn-primary" href={planRoute}>{planLabel}</a></div>}
            </div>}
        </div>
      </div>
    </div></div>
    <div className="row mb-3 mb-md-0"><div className="col-xl-12">
      <div className="block block-rounded js-appear-enabled">
        <div className="block-header block-header-default"><h3 className="block-title">{t('捷径')}</h3></div>
        <div className="block-content p-0"><div className="justify-content-md-between align-items-md-center">
          <div className="mb-3">
            <a className="v2board-shortcuts-item" href="#/knowledge" tabIndex={0}>
              <div>{t('查看教程')}</div>
              <div className="description">{t('学习如何使用')} {window.settings.title}</div>
              <i className="nav-main-link-icon si si-book-open" aria-hidden="true" />
            </a>
            <button className="v2board-shortcuts-item" disabled={!url} data-testid="dashboard-quick"
              aria-haspopup="dialog" onClick={event => { setCopyStatus(''); open('quick', event.currentTarget) }}>
              <div>{t('一键订阅')}</div>
              <div className="description">{t('快速将节点导入对应客户端进行使用')}</div>
              <i className="nav-main-link-icon si si-feed" aria-hidden="true" />
            </button>
            <a ref={alternative} className="v2board-shortcuts-item" href={planRoute} tabIndex={0} data-testid="dashboard-plan">
              <div>{planLabel}</div>
              <div className="description">{t(renew ? '对您当前的订阅进行续费' : '对您当前的订阅进行购买')}</div>
              <i className={'nav-main-link-icon si si-' + (renew ? 'clock' : 'bag')} aria-hidden="true" />
            </a>
            <a className="v2board-shortcuts-item" href="#/ticket" tabIndex={0}>
              <div>{t('遇到问题')}</div>
              <div className="description">{t('遇到问题可以通过工单与我们沟通')}</div>
              <i className="nav-main-link-icon si si-support" aria-hidden="true" />
            </a>
          </div>
        </div></div>
      </div>
    </div></div>
    {overlay && <dialog ref={showModal} className={'dashboard-dialog ant-modal-wrap ant-modal-mask' +
      (quick && mobile ? ' dashboard-sheet' : quick || overlay === 'qr' ? ' ant-modal-centered' : '')}
      aria-label={title} aria-busy={busy} aria-describedby={confirming ? 'dashboard-warning' : undefined}
      onCancel={event => { event.preventDefault(); dismiss() }}
      onClick={event => { if (event.target === event.currentTarget) dismiss() }}>
      <div className={'ant-modal' + (confirming ? ' ant-modal-confirm ant-modal-confirm-confirm' : '')}>
        <div className="ant-modal-content">
          {confirming && plan && <div className="ant-modal-body"><div className="ant-modal-confirm-body-wrapper">
            <div className="ant-modal-confirm-body">
              <span className="anticon" aria-hidden="true"><i className="fa fa-exclamation-circle" /></span>
              <span className="ant-modal-confirm-title">{title}</span>
              <div className="ant-modal-confirm-content" id="dashboard-warning">
                {overlay === 'period' ? actions.warning : <>
                  {t('点击「确定」将会跳转到收银台，支付订单后系统将会清空您当月已使用流量。')}
                  {currency.data && <div className="mt-2">{t('流量重置包')} <bdi>{currency.data}{(plan.resetPrice / 100).toFixed(2)}</bdi></div>}
                </>}
              </div>
            </div>
            <div className="ant-modal-confirm-btns">
              <button className="ant-btn" onClick={dismiss} disabled={busy} data-testid="dashboard-cancel">{t('取消')}</button>
              <button className="ant-btn ant-btn-primary" onClick={confirmAction} disabled={busy} data-testid="dashboard-confirm">
                {busy ? t('loading') : t('确定')}
              </button>
            </div>
          </div></div>}
          {typeof overlay === 'object' && <>
            <button className="ant-modal-close" aria-label={t('关闭')} onClick={dismiss}>
              <span className="ant-modal-close-x" aria-hidden="true">×</span>
            </button>
            <div className="ant-modal-header"><div className="ant-modal-title">{title}</div></div>
            <div className="ant-modal-body notice-content">{noticeBody(overlay.content)}</div>
          </>}
          {quick && url && <div className="oneClickSubscribe___2t9Xg">
            <button className="item___yrtOv" onClick={copySubscription} data-testid="dashboard-copy">
              <div><i className="fa fa-copy mr-2" aria-hidden="true" /></div>
              <div>{t('复制订阅地址')}</div>
            </button>
            {copyStatus && <div role="status" className="text-center">{t(copyStatus)}</div>}
            <button className="item___yrtOv" ref={qrButton} onClick={() => setOverlay('qr')} data-testid="dashboard-qr">
              <div><i className="fa fa-qrcode mr-2" aria-hidden="true" /></div>
              <div>{t('扫描二维码订阅')}</div>
            </button>
            {clients(url).map(app => <button className="item___yrtOv" key={app.name} onClick={() => { location.href = app.href }}>
              <div><img src={'/theme/default/assets/images/icon/' + app.name + '.png'} alt="" /></div>
              <div>{t('导入到')} {app.name}</div>
            </button>)}
            <div className="p-2"><a className="ant-btn ant-btn-lg ant-btn-block ant-btn-primary" href="#/knowledge">
              {t('不会使用，查看使用教程')}
            </a></div>
          </div>}
          {overlay === 'qr' && url && <div className="ant-modal-body text-center">
            {url.length <= 2953 ? <>
              <QRCodeSVG value={url} title={t('扫描二维码订阅')} />
              <div className="mt-2">{t('使用支持扫码的客户端进行订阅')}</div>
            </> : <div role="alert">{t('error')}</div>}
          </div>}
          {(quick || overlay === 'qr') && <button type="button" className="ant-modal-close subscription-close"
            aria-label={t('关闭')} ref={closeButton} onClick={dismiss} data-testid="subscription-close">
            <span aria-hidden="true">×</span>
          </button>}
        </div>
      </div>
    </dialog>}
  </div>
}
