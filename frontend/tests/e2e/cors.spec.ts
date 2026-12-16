import { createServer } from 'node:http'
import { once } from 'node:events'
import { expect, test } from '@playwright/test'
import { state } from './session'

test('only an explicitly listed panel origin can read the API without cookies', async ({ page, request }) => {
  await state(request)
  const preflight = await request.fetch('/api/v1/health', { method: 'OPTIONS', headers: {
    Origin: 'http://127.0.0.1:18081', 'Access-Control-Request-Method': 'GET',
    'Access-Control-Request-Headers': 'X-Requested-With',
  } })
  expect(preflight.status()).toBe(204)
  expect(preflight.headers()['access-control-allow-origin']).toBe('http://127.0.0.1:18081')
  expect(preflight.headers()['access-control-allow-headers']).toContain('X-Requested-With')
  for (const port of [18081, 18082]) {
    // Load a real loopback document so Chrome checks CORS between two local origins.
    const source = createServer((_, response) => {
      response.writeHead(200, { 'Content-Type': 'text/html' })
      response.end('<title>Test</title>')
    })
    source.listen(port, '127.0.0.1')
    await once(source, 'listening')
    try {
      await page.goto('http://127.0.0.1:' + port)
    } finally {
      source.close()
    }
    for (const credentials of ['omit', 'include'] as const) {
      const result = await page.evaluate(async mode => {
        try {
          const response = await fetch('http://127.0.0.1:18080/api/v1/health', {
            credentials: mode, headers: { 'X-Requested-With': 'XMLHttpRequest' },
          })
          return (await response.json()).data.status
        } catch { return 'blocked' }
      }, credentials)
      expect(result).toBe(port === 18081 && credentials === 'omit' ? 'ok' : 'blocked')
    }
  }
})
