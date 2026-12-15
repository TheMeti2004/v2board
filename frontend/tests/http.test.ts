import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { get, HttpError } from '../src/shared/http'

const send = vi.fn<typeof fetch>()
const signal = new AbortController().signal

beforeEach(() => {
  vi.stubGlobal('fetch', send)
  vi.stubGlobal('adminI18n', { locale: 'en-US' })
  localStorage.setItem('authorization', 'test-session')
})
afterEach(() => {
  vi.unstubAllGlobals()
  send.mockReset()
  localStorage.clear()
})

describe('admin API', () => {
  it.each([['en-US','en-US'], ['fa-IR','en-US'], ['zh-CN','zh-CN']] as const)(
    'matches legacy language for %s', async (locale, header) => {
      window.adminI18n.locale = locale
      send.mockResolvedValue(Response.json({ data: false }))
      await expect(get('user/info', signal)).resolves.toBe(false)
      expect(send).toHaveBeenCalledWith(new URL('/api/v1/user/info', location.origin), expect.objectContaining({
        credentials: 'same-origin', signal: expect.anything(), redirect: 'error',
        headers: expect.objectContaining({ Authorization: 'test-session', 'Content-Language': header }),
      }))
    })

  it('does not send a request without a session', async () => {
    localStorage.clear()
    await expect(get('user/info', signal)).rejects.toMatchObject({status: 401})
    expect(send).not.toHaveBeenCalled()
  })

  it('rejects invalid data and never retries a failed request', async () => {
    send.mockResolvedValueOnce(Response.json({ detail: 'internal error' }, {status: 403}))
    await expect(get('user/info', signal)).rejects.toEqual(new HttpError(403))
    expect(send).toHaveBeenCalledTimes(1)
    send.mockResolvedValueOnce(Response.json({ unexpected: true }))
    await expect(get('user/info', signal)).rejects.toMatchObject({status: 502})
  })
})
