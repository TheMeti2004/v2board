import errorKeys from '../../../resources/panel-errors.json'

export class HttpError extends Error {
  readonly serverMessage: string
  constructor(readonly status: number, readonly detail = '', readonly code = '', readonly limit = '') {
    super('API request failed (' + status + ')')
    // Older callers compare the original translation key. Keep the localized detail separate.
    this.serverMessage = Object.hasOwn(errorKeys, code) ? errorKeys[code as keyof typeof errorKeys] : detail
  }
}

// Callers narrow the response to the data type expected by their own page.
export async function send(path: string, signal?: AbortSignal, body?: object,
  authorization = localStorage.getItem('authorization'), userLocale?: string): Promise<Response> {
  const url = new URL('/api/v1/' + path, location.origin)
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/v1/')) {
    throw new TypeError('Invalid API path')
  }

  const guest = !!userLocale && ['guest/comm/config', 'passport/auth/register', 'passport/auth/forget',
    'passport/comm/sendEmailVerify'].includes(url.pathname.slice('/api/v1/'.length))
  if (!guest && !authorization && path !== 'passport/auth/login' && !path.startsWith('passport/auth/token2Login?verify=')) throw new HttpError(401)
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000),
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      Accept: 'application/json',
      ...(authorization && { Authorization: authorization }),
      'Content-Language': userLocale ?? window.adminI18n.locale,
      'X-V2Board-Panel': userLocale ? 'user' : 'admin',
    },
  })
  if (!response.ok) {
    const error: unknown = await response.json().catch(() => null)
    const message = error && typeof error === 'object' && 'message' in error &&
      typeof error.message === 'string' ? error.message : ''
    throw new HttpError(response.status, message, response.headers.get('X-V2Board-Error') ?? '',
      response.headers.get('X-V2Board-Limit') ?? '')
  }
  return response
}

export async function envelope(response: Response) {
  const payload: unknown = await response.json()
  if (!payload || typeof payload !== 'object' || !('data' in payload)) {
    throw new HttpError(502)
  }
  return payload
}

async function request(path: string, signal: AbortSignal, body?: object) {
  return (await envelope(await send(path, signal, body))).data
}

export function get(path: string, signal: AbortSignal): Promise<unknown> {
  return request(path, signal)
}

export function post(path: string, body: object, signal: AbortSignal): Promise<unknown> {
  return request(path, signal, body)
}
