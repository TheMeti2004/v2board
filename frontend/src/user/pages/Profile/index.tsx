import { useEffect, useRef, useState, type FormEvent } from 'react'
import { get, post, postEnvelope } from '../../api'
import { rtl, t } from '../../i18n'
import { signOut } from '../../session'
import {
  actionError, checkDeposit, createDeposit, depositAmount, readAccount, readBinding, readConfig,
  settings, type Mutation, type Setting,
} from './account'
import { label, redeemedGift } from './messages'

type Account = Awaited<ReturnType<typeof readAccount>>
type Config = Awaited<ReturnType<typeof readConfig>>
type Dialog = Mutation | 'bind'
type Gift = { data: boolean, type: number, value: number }
const passwordFields = [
  ['old_password', 'old', '旧密码', '请输入旧密码'],
  ['new_password', 'new', '新密码', '请输入新密码'],
  ['re_password', 'repeat', '新密码', '请输入新密码'],
] as const
const reminders = ['remind_expire', 'remind_traffic'] as const
const modalWidth = { confirm: 416, bind: 520 }

export function Profile() {
  const [account, setAccount] = useState<Account>()
  const [config, setConfig] = useState<Config>()
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [reload, setReload] = useState(0)
  const [depositLocked, setDepositLocked] = useState(false)
  const [action, setAction] = useState<Dialog | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ message: string, success?: boolean }>()
  const [dialogMessage, setDialogMessage] = useState('')
  const [binding, setBinding] = useState<Awaited<ReturnType<typeof readBinding>>>()
  const page = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const gift = useRef<HTMLInputElement>(null)
  const passwordForm = useRef<HTMLFormElement>(null)
  const amount = useRef<HTMLInputElement>(null)
  const pending = useRef<AbortController | null>(null)
  const leaving = useRef(false)

  useEffect(() => {
    const request = new AbortController()
    const { signal } = request
    setState('loading')
    Promise.all([readAccount(signal), readConfig(signal), checkDeposit(signal)]).then(([user, site, locked]) => {
      if (signal.aborted) return
      setAccount(user)
      setConfig(site)
      setDepositLocked(locked)
      setState('ready')
    }).catch(() => { if (!signal.aborted) setState('failed') })
    return () => request.abort()
  }, [reload])

  useEffect(() => {
    function dirty() {
      const inputs = page.current?.querySelectorAll('input')
      return !leaving.current && inputs && Array.from(inputs).some(input => input.value !== '')
    }
    function leave(event: Event) {
      if (!dirty()) return
      if (!window.confirm(label('discard'))) event.preventDefault()
      else leaving.current = true
    }
    function beforeUnload(event: BeforeUnloadEvent) {
      if (dirty()) {
        event.preventDefault()
        event.returnValue = true
      }
    }
    function logout() { leaving.current = true }
    window.addEventListener('user:leave', leave)
    window.addEventListener('user:logout', logout)
    window.addEventListener('beforeunload', beforeUnload)
    return () => {
      pending.current?.abort()
      window.removeEventListener('user:leave', leave)
      window.removeEventListener('user:logout', logout)
      window.removeEventListener('beforeunload', beforeUnload)
    }
  }, [])

  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(undefined), 5000)
    return () => clearTimeout(timeout)
  }, [notice])

  useEffect(() => {
    if (!action) {
      dialog.current?.close()
      return
    }
    dialog.current?.showModal()
    if (action !== 'bind') return
    const request = new AbortController()
    readBinding(request.signal).then(result => {
      if (!request.signal.aborted) setBinding(result)
    }).catch(() => { if (!request.signal.aborted) setDialogMessage(t('error')) })
    return () => request.abort()
  }, [action])

  function open(next: Dialog) {
    if (pending.current || action || (next === 'deposit' && depositLocked)) return
    setNotice(undefined)
    setDialogMessage('')
    setAction(next)
  }

  function cancel() {
    if (pending.current) return
    setBinding(undefined)
    setAction(null)
  }

  function reviewGift(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (gift.current?.value.trim()) open('gift')
    else {
      setNotice({ message: t('请输入礼品卡') })
      gift.current?.focus()
    }
  }

  function reviewPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const password = String(fields.get('new_password') ?? '')
    const empty = form.querySelector<HTMLInputElement>('input:invalid')
    if (empty) {
      setNotice({ message: t('required') })
      empty.focus()
    } else if (password !== fields.get('re_password')) {
      setNotice({ message: rtl ? t('passwordMismatch') : t('两次新密码输入不同') })
      form.querySelector<HTMLInputElement>('[name="re_password"]')?.focus()
    } else if (Array.from(password).length < 8) {
      setNotice({ message: t('shortPassword') })
      form.querySelector<HTMLInputElement>('[name="new_password"]')?.focus()
    } else open('password')
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!account || !config || !action || action === 'bind' || pending.current || state !== 'ready') return
    const value = action === 'deposit' ? depositAmount(amount.current?.value ?? '') : undefined
    if (value === null || (action === 'deposit' && depositLocked)) {
      setDialogMessage(label('range'))
      amount.current?.focus()
      return
    }

    const request = new AbortController()
    const { signal } = request
    pending.current = request
    setBusy(true)
    let message: string = label('saved')
    try {
      if (action === 'deposit') {
        if (value === undefined) return
        const trade = await createDeposit(value, signal)
        if (signal.aborted) return
        leaving.current = true
        location.hash = '/order/' + trade
        return
      }
      if (action === 'password') {
        const fields = new FormData(passwordForm.current!)
        const changed = await post<boolean>('user/changePassword', {
          old_password: fields.get('old_password'), new_password: fields.get('new_password'),
        }, signal)
        if (changed !== true) throw Error('Unconfirmed password change')
        if (!signal.aborted) signOut()
        return
      }
      if (action === 'gift') {
        const result = await postEnvelope<Gift>('user/redeemgiftcard', { giftcard: gift.current!.value.trim() }, signal)
        if (result.data !== true) throw Error('Unconfirmed redemption')
        if (gift.current) gift.current.value = ''
        message = redeemedGift(Number(result.type), Number(result.value), config.currency)
      } else if (action === 'reset' || action === 'unbind') {
        // These legacy GETs mutate the account. Only this confirmed submit may issue them.
        const reset = action === 'reset'
        const response = await get<unknown>(reset ? 'user/resetSecurity' : 'user/unbindTelegram', signal)
        if (reset ? typeof response !== 'string' || !response : response !== true) throw Error('Unconfirmed change')
        message = t('重置成功')
      } else {
        const updated = await post<boolean>('user/update', { [action]: account[action] ? 0 : 1 }, signal)
        if (updated !== true) throw Error('Unconfirmed setting')
      }
      if (signal.aborted) return
      // Refresh failures must never cause another attempt at the change itself.
      try {
        const [updated] = await Promise.all([
          readAccount(signal),
          (action === 'reset' || action === 'unbind') && get('user/getSubscribe', signal),
        ])
        if (!signal.aborted) setAccount(updated)
      } catch {
        if (!signal.aborted) setState('failed')
      }
      if (!signal.aborted) setNotice({ message, success: true })
    } catch (error) {
      if (signal.aborted) return
      if (action === 'deposit') setDepositLocked(true)
      setNotice({ message: actionError(action, error) })
    } finally {
      pending.current = null
      if (!signal.aborted) {
        setBusy(false)
        setAction(null)
      }
    }
  }

  async function copyCommand() {
    if (!binding) return
    try {
      await navigator.clipboard.writeText(binding.command)
      setDialogMessage(t('复制成功'))
    } catch {
      setDialogMessage(t('error'))
    }
  }

  const status = state === 'failed' ? <div role="alert" className="alert alert-danger">{t('error')}{' '}
    <button className="ant-btn" onClick={() => setReload(count => count + 1)}>{t('retry')}</button>
  </div> : state === 'loading' && <div role="status">{t('loading')}</div>
  if (!account || !config) return <div className="content content-full">{status}</div>
  const disabled = busy || state !== 'ready'
  const toggle = (key: Setting) => (
    <button type="button" id={'profile-' + key} data-testid={'profile-' + key} role="switch"
      aria-checked={account[key]} aria-label={t(settings[key])} disabled={disabled}
      className={'ant-switch' + (account[key] ? ' ant-switch-checked' : '') + (busy && action === key ? ' ant-switch-loading' : '')}
      onClick={() => open(key)}>
      <span className="ant-switch-inner" />
    </button>
  )
  const title = action === 'reset' ? t('确定要重置订阅信息？') : action === 'unbind' ? label('unbind')
    : action === 'password' ? t('修改密码') : action === 'gift' ? t('礼品卡') : action === 'deposit' ? t('充值')
    : action === 'bind' ? t('绑定Telegram') : action ? t(settings[action]) : ''

  return <div className="content content-full" data-testid="profile" ref={page}>
    {notice && <div className="ant-message" role={notice.success ? 'status' : 'alert'} data-testid="profile-message">
      <div className="ant-message-notice"><div className="ant-message-notice-content">
        <div className={notice.success ? 'ant-message-success' : 'ant-message-error'}>
          <span className="anticon" aria-hidden="true">
            <i className={notice.success ? 'fa fa-check-circle' : 'fa fa-times-circle'} />
          </span>
          {notice.message}
        </div>
      </div></div>
    </div>}
    {status}
    <div className="row mb-3 mb-md-0"><div className="col-lg-12">
      <div className="block"><div className="block-content pb-3">
        <i className={'fa fa-wallet fa-2x text-gray-light ' + (rtl ? 'float-left' : 'float-right')} aria-hidden="true" />
        <div className="pb-sm-3">
          <p className="text-muted w-75">{t('我的钱包(仅消费)')}</p>
          <p className="display-4 text-black font-w300 mb-2" data-testid="profile-balance">
            <bdi dir="ltr">{account.balance}</bdi><span className={'font-size-h5 text-muted ' + (rtl ? 'mr-4' : 'ml-4')}>{config.currency}</span>
          </p>
          <span className="text-muted">{t('自动续费')} {toggle('auto_renewal')}</span>
          <div className="pt-3">
            <button type="button" className="ant-btn ant-btn-primary" data-testid="profile-deposit"
              onClick={() => open('deposit')} disabled={disabled || depositLocked}><span>{t('充值')}</span></button>
            {depositLocked && <div className="alert alert-warning mt-3 mb-0" role="alert">
              {t('unknown')} <a href="#/order" data-testid="profile-orders">{t('我的订单')}</a>
            </div>}
          </div>
        </div>
      </div></div>
    </div></div>
    <div className="row mb-3 mb-md-0"><div className="col-md-12">
      <div className="block block-rounded">
        <div className="block-header block-header-default"><h3 className="block-title">{t('礼品卡')}</h3></div>
        <div className="block-content">
          <form method="post" className="row push" noValidate onSubmit={reviewGift} aria-label={t('礼品卡')}>
            <div className="col-lg-8 col-xl-5">
              <div className="form-group">
                <input ref={gift} name="giftcard" className="form-control" data-testid="profile-giftcard"
                  placeholder={t('请输入礼品卡')} aria-label={t('请输入礼品卡')} autoComplete="one-time-code"
                  required readOnly={busy} />
              </div>
              <button type="submit" className="ant-btn ant-btn-primary" disabled={disabled} data-testid="profile-redeem">
                <span>{t('兑换')}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div></div>
    <div className="row mb-3 mb-md-0"><div className="col-md-12">
      <div className="block block-rounded">
        <div className="block-header block-header-default">
          <h3 className="block-title">{t('修改密码')}</h3><div className="block-options" />
        </div>
        <div className="block-content">
          <form method="post" className="row push" ref={passwordForm} noValidate onSubmit={reviewPassword} aria-label={t('修改密码')}>
            <div className="col-lg-8 col-xl-5">
              {passwordFields.map(([name, id, key, placeholder]) => <div key={id} className="form-group">
                <label htmlFor={'profile-' + id}>{t(key)}</label>
                <input type="password" name={name} id={'profile-' + id} className="form-control"
                  autoComplete={id === 'old' ? 'current-password' : 'new-password'} placeholder={t(placeholder)}
                  aria-label={id === 'repeat' ? t('确认') + ' ' + t(key) : undefined}
                  data-testid={'profile-' + id + '-password'} required readOnly={busy} />
              </div>)}
              <button type="submit" className="ant-btn ant-btn-primary" disabled={disabled} data-testid="profile-save">
                <span>{t('保存')}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div></div>
    <div className="row mb-3 mb-md-0"><div className="col-md-12">
      <div className="block block-rounded">
        <div className="block-header block-header-default"><h3 className="block-title">{t('通知')}</h3></div>
        <div className="block-content"><div className="row"><div className="col-lg-8 col-xl-5">
          {reminders.map(key => <div className="form-group" key={key}>
            <label htmlFor={'profile-' + key}>{t(settings[key])}</label>
            <div>{toggle(key)}</div>
          </div>)}
        </div></div></div>
      </div>
    </div></div>
    <div className="row mb-3 mb-md-0"><div className="col-md-12">
      {config.telegram && <div className={'block block-rounded ' + (account.telegramId ? 'unbind_telegram' : 'bind_telegram')}>
        <div className="block-header block-header-default">
          <h3 className="block-title">{t('绑定Telegram')}</h3>
          <div className="block-options">
            {account.telegramId
              ? <button className="ant-btn ant-btn-danger" data-testid="profile-unbind" disabled={disabled}
                  onClick={() => open('unbind')}>{label('unbind')}</button>
              : <button className="btn btn-primary btn-sm btn-rounded px-3" data-testid="profile-bind" disabled={disabled}
                  onClick={() => open('bind')}>{t('立即开始')}</button>}
          </div>
        </div>
        {account.telegramId && <div className="block-options"><bdi dir="ltr">Telegram ID: {account.telegramId}</bdi></div>}
      </div>}
      {config.discussion && <div className="block block-rounded join_telegram_disscuss">
        <div className="block-header block-header-default">
          <h3 className="block-title">{t('Telegram 讨论组')}</h3>
          <div className="block-options">
            <a className="btn btn-primary btn-sm btn-rounded px-3" data-testid="profile-join"
              href={config.discussion} target="_blank" rel="noopener noreferrer">{t('立即加入')}</a>
          </div>
        </div>
      </div>}
      <div className="block block-rounded">
        <div className="block-header block-header-default">
          <h3 className="block-title">{t('重置订阅信息')}</h3><div className="block-options" />
        </div>
        <div className="block-content"><div className="row push"><div className="col-md-12">
          <div className="alert alert-warning mb-3" role="alert">{t('重置订阅提示信息')}</div>
          <button type="button" className="ant-btn ant-btn-danger" disabled={disabled}
            onClick={() => open('reset')} data-testid="profile-reset"><span>{t('重置')}</span></button>
        </div></div></div>
      </div>
    </div></div>
    <dialog ref={dialog} className="ant-modal-wrap ant-modal-mask w-100 mw-100 mh-100 border-0 p-0 m-0"
      aria-label={title} data-testid="profile-dialog" aria-busy={busy}
      onCancel={event => { event.preventDefault(); cancel() }}>
      {action === 'bind' ? <div className="ant-modal" style={{ width: modalWidth.bind }}>
        <div className="ant-modal-content">
          <button className="ant-modal-close" onClick={cancel} aria-label={t('关闭')}>
            <span className="ant-modal-close-x"><i className="fa fa-times" aria-hidden="true" /></span>
          </button>
          <div className="ant-modal-header"><div id="profile-title" className="ant-modal-title">{title}</div></div>
          <div className="ant-modal-body">
            {binding ? <>
              <h2 className="content-heading pt-1"><i className="fa fa-arrow-right text-info mr-1" aria-hidden="true" /> {t('第一步')}</h2>
              <div>{t('打开Telegram搜索')} <a href={'https://t.me/' + binding.username} target="_blank" rel="noopener noreferrer">
                <bdi dir="ltr">@{binding.username}</bdi>
              </a></div>
              <h2 className="content-heading"><i className="fa fa-arrow-right text-info mr-1" aria-hidden="true" /> {t('第二步')}</h2>
              <div>{t('向机器人发送你的')}<br />
                <button className="btn p-0 border-0 text-break text-left" data-testid="profile-copy" onClick={copyCommand}>
                  <code dir="ltr">{binding.command}</code>
                </button>
              </div>
            </> : !dialogMessage && <span role="status">{t('loading')}</span>}
            {dialogMessage && <div role="status">{dialogMessage}</div>}
          </div>
          <div className="ant-modal-footer">
            <button className="ant-btn ant-btn-primary" onClick={cancel} data-testid="profile-cancel">{t('我知道了')}</button>
          </div>
        </div>
      </div> : action && <form method="dialog" className="ant-modal ant-modal-confirm ant-modal-confirm-confirm"
        style={{ width: modalWidth.confirm }} onSubmit={confirm} noValidate>
        <div className="ant-modal-content"><div className="ant-modal-body"><div className="ant-modal-confirm-body-wrapper">
          <div className="ant-modal-confirm-body">
            <span className="anticon" aria-hidden="true"><i className="fa fa-question-circle" /></span>
            <span className="ant-modal-confirm-title" id="profile-title">
              {action === 'deposit' ? <input className="form-control" data-testid="profile-amount" ref={amount}
                placeholder={label('amount') + ' ' + config.currency} inputMode="decimal" autoComplete="one-time-code"
                aria-label={label('amount') + ' ' + config.currency} onInput={() => setDialogMessage('')}
                aria-invalid={!!dialogMessage} readOnly={busy} required /> : title}
            </span>
            <div className="ant-modal-confirm-content">
              {action === 'reset' ? t('如果你的订阅地址或信息泄露可以进行此操作。重置后你的UUID及订阅将会变更，需要重新进行订阅。')
                : action === 'unbind' ? label('rebind') : action === 'password' ? label('signIn')
                : action === 'gift' ? t('兑换') : action === 'deposit' ? null : label(account[action] ? 'off' : 'on')}
              {dialogMessage && <div className="text-danger" role="alert">{dialogMessage}</div>}
            </div>
          </div>
          <div className="ant-modal-confirm-btns">
            <button type="button" className="ant-btn" onClick={cancel} disabled={busy} data-testid="profile-cancel">{t('取消')}</button>
            <button type="submit" className="ant-btn ant-btn-primary" disabled={busy} data-testid="profile-confirm">
              {busy ? <span className="spinner-border spinner-border-sm" role="status" aria-label={t('loading')} /> : t('确认')}
            </button>
          </div>
        </div></div></div>
      </form>}
    </dialog>
  </div>
}
