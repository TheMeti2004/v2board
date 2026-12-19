import { envelope, HttpError, send } from '../shared/http'
import { locale, t } from './i18n'
import { signOut } from './session'

async function request<T>(path: string, signal: AbortSignal, body?: object, full = false): Promise<T> {
  const privateRoute = path.startsWith('user/')
  const token = localStorage.getItem('authorization')
  try {
    const payload = await envelope(await send(path, signal, body, privateRoute ? token : null, locale))
    if (signal.aborted || token !== localStorage.getItem('authorization')) throw new DOMException('Session changed', 'AbortError')
    return (full ? payload : payload.data) as T
  } catch (error) {
    if (!signal.aborted && privateRoute && path !== 'user/checkLogin' && token === localStorage.getItem('authorization') &&
        error instanceof HttpError && [401,403].includes(error.status)) signOut(location.hash.slice(1))
    throw error
  }
}

export function get<T>(path: string, signal: AbortSignal) {
  return request<T>(path, signal)
}

// Paginated reads (such as commission history) include a total alongside data.
export function getEnvelope<T>(path: string, signal: AbortSignal) {
  return request<T>(path, signal, undefined, true)
}

export function post<T>(path: string, body: object, signal: AbortSignal) {
  return request<T>(path, signal, body)
}

export function postEnvelope<T>(path: string, body: object, signal: AbortSignal) {
  return request<T>(path, signal, body, true)
}

export function userError(error: unknown) {
  if (error instanceof HttpError) {
    if (error.code === 'email_invalid') return t('emailError')
    if (error.code === 'password_short') return t('shortPassword')
    if (error.code === 'verification_invalid') return t('invalidCode')
    if (error.status === 429 || /has been sent|验证码已发送|قبلاً ارسال|ارسال شده/i.test(error.serverMessage)) return t('wait')
    if (/email format|email already exists|this email is registered/i.test(error.serverMessage)) return t('emailError')
    if (/password must be greater/i.test(error.serverMessage)) return t('shortPassword')
    if (/invitation code|verification code|验证码|邀请码|کد تأیید/i.test(error.serverMessage)) return t('invalidCode')
    if (/registration has closed/i.test(error.serverMessage)) return t('closed')
    if (/incorrect email or password/i.test(error.serverMessage)) return t('invalidLogin')
  }
  return t('error')
}
