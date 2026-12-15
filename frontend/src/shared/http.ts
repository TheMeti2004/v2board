export class HttpError extends Error {
  constructor(readonly status: number, readonly serverMessage = '') {
    super('API request failed (' + status + ')')
  }
}

// Callers narrow the response to the data type expected by their own page.
async function request(path: string, signal: AbortSignal, body?: object): Promise<unknown> {
  const url = new URL('/api/v1/' + path, location.origin)
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/v1/')) {
    throw new TypeError('Invalid API path')
  }

  const authorization = localStorage.getItem('authorization')
  if (!authorization) throw new HttpError(401)
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      Accept: 'application/json',
      Authorization: authorization,
      'Content-Language': window.adminI18n.locale === 'zh-CN' ? 'zh-CN' : 'en-US',
    },
  })
  if (!response.ok) {
    const error: unknown = await response.json().catch(() => null)
    const message = error && typeof error === 'object' && 'message' in error &&
      typeof error.message === 'string' ? error.message : ''
    throw new HttpError(response.status, message)
  }
  const payload: unknown = await response.json()
  if (!payload || typeof payload !== 'object' || !('data' in payload)) {
    throw new HttpError(502)
  }
  return payload.data
}

export function get(path: string, signal: AbortSignal): Promise<unknown> {
  return request(path, signal)
}

export function post(path: string, body: object, signal: AbortSignal): Promise<unknown> {
  return request(path, signal, body)
}
