import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { HttpError } from '../../../shared/http'
import { get, post } from '../../api'
import { t } from '../../i18n'
import { AuthBox } from '../../layout/AuthBox'
import { goAfterLogin, hasSession, signOut, startSession } from '../../session'

function loginQuery() {
  const index = location.hash.indexOf('?')
  return new URLSearchParams(index < 0 ? '' : location.hash.slice(index + 1))
}

export function Login() {
  const [initial] = useState<'link' | 'session' | null>(() =>
    loginQuery().has('verify') ? 'link' : hasSession() ? 'session' : null)
  const [busy, setBusy] = useState(initial !== null)
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)

  const authenticate = useCallback(async (source: 'link' | 'session' | { email: string, password: string }) => {
    if (pending.current) return
    const controller = new AbortController()
    const { signal } = controller
    pending.current = controller
    setBusy(true)
    setError('')
    const query = loginQuery()
    const redirect = query.get('redirect')
    try {
      if (source === 'session') {
        const session = await get<{ is_login: boolean }>('user/checkLogin', signal)
        if (signal.aborted) return
        if (session?.is_login === true) goAfterLogin(redirect)
        else signOut(redirect)
      } else if (source === 'link') {
        const verify = query.get('verify')
        query.delete('verify')
        history.replaceState(history.state, '', '#/login' + (query.size ? '?' + query : ''))
        if (!verify) {
          setError('expiredLink')
          return
        }
        const params = new URLSearchParams({ verify })
        const data = await get<unknown>('passport/auth/token2Login?' + params, signal)
        if (!signal.aborted) startSession(data, redirect)
      } else {
        const data = await post<unknown>('passport/auth/login', source, signal)
        if (!signal.aborted) startSession(data, redirect)
      }
    } catch (reason) {
      if (signal.aborted) return
      if (source === 'session' && reason instanceof HttpError && [401, 403].includes(reason.status)) {
        signOut(redirect)
      } else if (source !== 'session' && reason instanceof HttpError && (
        [400, 401, 403, 422].includes(reason.status) ||
        // The passport controller uses 500 for both bad credentials and unrelated failures.
        ['Token error', '令牌有误', 'Incorrect email or password', '邮箱或密码错误'].includes(reason.serverMessage)
      )) {
        setError(source === 'link' ? 'expiredLink' : 'invalidLogin')
      } else {
        setError('error')
      }
    } finally {
      if (!signal.aborted) {
        pending.current = null
        setBusy(false)
      }
    }
  }, [])

  useEffect(() => {
    // Let a discarded StrictMode mount clean up before consuming a single-use link.
    let active = true
    if (initial) queueMicrotask(() => { if (active) void authenticate(initial) })
    return () => {
      active = false
      pending.current?.abort()
      pending.current = null
    }
  }, [authenticate, initial])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    void authenticate({
      email: String(fields.get('email')).trim(),
      password: String(fields.get('password')),
    })
  }

  return (
    <AuthBox links={<>
      <a className="font-size-sm text-muted" href="#/register">{t('注册')}</a>
      <span className="ant-divider ant-divider-vertical" aria-hidden="true" />
      <a className="font-size-sm text-muted" href="#/forgetpassword">{t('忘记密码')}</a>
    </>}>
      <form method="post" aria-label={t('登入')} aria-busy={busy} onSubmit={submit}
        onInput={() => setError('')} noValidate>
        {error && <div role="alert" className="alert alert-danger">{t(error)}</div>}
        <div className="form-group">
          <label htmlFor="login-email">{t('邮箱')}</label>
          <input id="login-email" type="text" name="email" autoComplete="username" inputMode="email" readOnly={busy}
            className="form-control form-control-alt" data-testid="login-email"
            placeholder={t('邮箱')} />
        </div>
        <div className="form-group">
          <label htmlFor="login-password">{t('密码')}</label>
          <input id="login-password" type="password" name="password" autoComplete="current-password" readOnly={busy}
            className="form-control form-control-alt" data-testid="login-password"
            placeholder={t('密码')} />
        </div>
        <div className="form-group mb-0">
          <button type="submit" className="btn btn-block btn-primary font-w400" disabled={busy}
            aria-label={busy ? t('loading') : undefined} data-testid="login-submit">
            {busy ? <span className="spinner-border spinner-border-sm" aria-hidden="true" />
              : <span><i className="si si-login mr-1" aria-hidden="true" />{t('登入')}</span>}
          </button>
        </div>
      </form>
    </AuthBox>
  )
}
