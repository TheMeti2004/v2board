import { useEffect, useRef, useState, type FormEvent } from 'react'
import { post, userError } from '../../api'
import { t } from '../../i18n'
import { AuthBox } from '../../layout/AuthBox'
import { Captcha, SendCode, useGuest } from '../../layout/Verification'

function termsUrl(value?: string | null) {
  if (!value) return
  try {
    const url = new URL(value, window.location.href)
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href
  } catch {
    return
  }
}

export function Register() {
  const { config, error: configError } = useGuest()
  const [address, setAddress] = useState('')
  const [suffix, setSuffix] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [captcha, setCaptcha] = useState('')
  const [captchaKey, setCaptchaKey] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])

  const invite = new URLSearchParams(window.location.hash.split('?')[1]).get('code') || ''
  const inviteLabel = t(config?.is_invite_force ? '邀请码' : '邀请码(选填)')
  const suffixes = config?.email_whitelist_suffix || []
  const selected = suffix || suffixes[0]
  const localPart = address.trim()
  const email = selected && localPart ? `${localPart}@${selected}` : localPart
  const terms = termsUrl(config?.tos_url)
  const [before, link, after] = t('我已阅读并同意 <a target="_blank" href="{url}">服务条款</a>')
    .split(/<a target="_blank" href="\{url\}">|<\/a>/)
  const needsCaptcha = config?.is_recaptcha === 1
  const disabled = busy || (needsCaptcha && !captcha)
  const invalidConfig = (needsCaptcha && !config.recaptcha_site_key) || (config?.tos_url && !terms)
  const message = error || (invalidConfig ? t('error') : '')

  function finishVerification(failure = '') {
    setError(failure)
    if (!needsCaptcha) return
    setCaptcha('')
    setCaptchaKey(key => key + 1)
  }

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!config || config.is_register_closed || pending.current || disabled) return
    const form = event.currentTarget
    const data = new FormData(form)
    const password = String(data.get('password') ?? '')
    const invitation = invite || String(data.get('invite_code') ?? '').trim()
    const code = String(data.get('email_code') ?? '').trim()
    if (config.tos_url && (!terms || !agreed)) {
      setError(t('agreeTerms'))
      return
    }
    if (!email || !password || !data.get('confirmation') || (config.is_email_verify && !code) ||
      (config.is_invite_force && !invitation)) {
      setError(t('required'))
      form.querySelector<HTMLInputElement>('input:invalid')?.focus()
      return
    }
    if (config.is_email_verify && !/^\d{6}$/.test(code)) {
      setError(t('invalidCode'))
      form.querySelector<HTMLInputElement>('[name="email_code"]')?.focus()
      return
    }
    if (password !== data.get('confirmation')) {
      setError(t('passwordMismatch'))
      form.querySelector<HTMLInputElement>('[name="confirmation"]')?.focus()
      return
    }
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    try {
      const result = await post<unknown>('passport/auth/register', {
        email,
        password,
        invite_code: invitation,
        email_code: code,
        ...(needsCaptcha && { recaptcha_data: captcha }),
      }, controller.signal)
      if (controller.signal.aborted) return
      if (result) window.location.hash = '/login'
      else finishVerification(t('error'))
    } catch (reason) {
      if (!controller.signal.aborted) finishVerification(userError(reason))
    } finally {
      pending.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  const links = <a className="font-size-sm text-muted" href="#/login">{t('返回登入')}</a>
  return (
    <AuthBox links={links}>
      {configError ? <div role="alert" className="alert alert-danger">{configError}</div> :
        !config ? <div className="content content-full text-center">
          <div className="spinner-grow text-primary" role="status">
            <span className="sr-only">{t('loading')}</span>
          </div>
        </div> :
        config.is_register_closed ? <div role="alert" className="alert alert-warning">{t('closed')}</div> :
        <form method="post" aria-label={t('注册')} aria-busy={busy} onSubmit={register}
          onChange={() => setError('')} noValidate aria-describedby={message ? 'register-error' : undefined}>
          {message && <div role="alert" id="register-error" className="alert alert-danger text-break mb-3">{message}</div>}
          <div className={suffixes.length ? 'form-group v2board-email-whitelist-enable' : 'form-group'}>
            <input type="text" name="email" inputMode="email" autoComplete="username"
              className="form-control form-control-alt" data-testid="register-email"
              aria-label={t('邮箱')} placeholder={t('邮箱')} value={address} required disabled={busy}
              onChange={event => setAddress(event.target.value)} />
            {suffixes.length > 0 && <select className="form-control form-control-alt"
              aria-label={`${t('邮箱')} @`} value={selected} disabled={busy}
              onChange={event => setSuffix(event.target.value)}>
              {suffixes.map(domain => <option key={domain} value={domain}>@{domain}</option>)}
            </select>}
          </div>
          {needsCaptcha && config.recaptcha_site_key &&
            <Captcha key={captchaKey} siteKey={config.recaptcha_site_key} onChange={setCaptcha} />}
          {config.is_email_verify === 1 && <div className="form-group form-row">
            <div className="col-9">
              <input type="text" name="email_code" inputMode="numeric" autoComplete="one-time-code"
                className="form-control form-control-alt" data-testid="register-code"
                aria-label={t('邮箱验证码')} placeholder={t('邮箱验证码')} required disabled={busy} />
            </div>
            <div className="col-3">
              <SendCode email={email} captcha={needsCaptcha ? captcha : undefined} disabled={disabled}
                onSent={finishVerification} onError={finishVerification} />
            </div>
          </div>}
          <div className="form-group">
            <input type="password" name="password" autoComplete="new-password"
              className="form-control form-control-alt" data-testid="register-password"
              aria-label={t('密码')} placeholder={t('密码')} required disabled={busy} />
          </div>
          <div className="form-group">
            <input type="password" name="confirmation" autoComplete="new-password"
              className="form-control form-control-alt" data-testid="register-confirm"
              aria-label={`${t('确认')} ${t('密码')}`} placeholder={t('密码')} required disabled={busy} />
          </div>
          <div className="form-group">
            <input key={invite} type="text" name="invite_code" autoComplete="off"
              className="form-control form-control-alt" data-testid="register-invite"
              aria-label={inviteLabel} placeholder={inviteLabel} defaultValue={invite}
              required={config.is_invite_force === 1} disabled={busy || Boolean(invite)} />
          </div>
          {config.tos_url && <div className="form-group">
            <div className="custom-control custom-checkbox custom-control-primary">
              <input type="checkbox" className="custom-control-input" id="register-tos" style={{ zIndex: 'inherit' }}
                data-testid="register-tos" checked={agreed} required disabled={busy || !terms}
                onChange={event => setAgreed(event.target.checked)} />
              <label className="custom-control-label" htmlFor="register-tos">
                {before}<a target="_blank" rel="noopener noreferrer" href={terms}>{link}</a>{after}
              </label>
            </div>
          </div>}
          <div className="form-group mb-0">
            <button className="btn btn-block btn-primary font-w400" type="submit"
              aria-label={busy ? t('loading') : undefined} data-testid="register-submit"
              disabled={disabled || Boolean(config.tos_url && !agreed)}>
              {busy ? <span className="spinner-border spinner-border-sm" aria-hidden="true" />
                : <span><i className="si si-emoticon-smile mr-1" aria-hidden="true" />{t('注册')}</span>}
            </button>
          </div>
        </form>}
    </AuthBox>
  )
}
