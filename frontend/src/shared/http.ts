export class HttpError extends Error {
  constructor(readonly status: number) {
    super('API request failed (' + status + ')')
  }
}

// Callers narrow the response to the data type expected by their own page.
export async function get(path: string, signal: AbortSignal): Promise<unknown> {
  const url = new URL('/api/v1/' + path, location.origin)
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/v1/')) {
    throw new TypeError('Invalid API path')
  }

  const authorization = localStorage.getItem('authorization')
  if (!authorization) throw new HttpError(401)
  const response = await fetch(url, {
    signal,
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      Authorization: authorization,
      'Content-Language': window.adminI18n.locale === 'zh-CN' ? 'zh-CN' : 'en-US',
    },
  })
  if (!response.ok) throw new HttpError(response.status)
  const payload: unknown = await response.json()
  if (!payload || typeof payload !== 'object' || !('data' in payload)) {
    throw new HttpError(502)
  }
  return payload.data
}
