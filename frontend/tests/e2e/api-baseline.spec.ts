import { expect, test, type APIRequestContext } from '@playwright/test'
import { login, state } from './session'

// P7 API contract. Compare only stable fields from tests/e2e/seed.php.
// Never persist login responses, generated IDs, credentials or runtime timestamps.
const plans = [
  { id: 1, name: 'Demo Basic', month_price: 500, transfer_enable: 30 },
  { id: 2, name: 'Demo Premium', month_price: 1000, transfer_enable: 100 },
  { id: 3, name: 'Demo Ultimate', month_price: 1500, transfer_enable: 200 },
]
const purchase = {
  trade_no: 'E2E-COMPLETE-001', period: 'month_price', plan_id: 2,
  status: 3, total_amount: 1000, plan: plans[1]!,
}

async function get(request: APIRequestContext, token: string, path: string, status = 200) {
  const response = await request.get('/api/v1/' + path, {
    headers: { Authorization: token, Accept: 'application/json' }, maxRedirects: 0,
  })
  expect(response.status(), path).toBe(status)
  expect(response.headers()['content-type']).toContain('application/json')
  return response.json()
}

test('baseline: health checks both services without caching', async ({ request }) => {
  await state(request)
  const response = await request.get('/api/v1/health', { maxRedirects: 0 })
  expect(response.status()).toBe(200)
  expect(response.headers()['cache-control']).toContain('no-store')
  expect(await response.json()).toEqual({ data: { status: 'ok', checks: { mysql: true, redis: true } } })
})

test('baseline: both panels and plan detail agree on prices in minor units', async ({ request }) => {
  const user = await login(request, 2)
  const admin = await login(request, 0)
  expect((await get(request, user, 'user/plan/fetch')).data).toMatchObject(plans)
  expect((await get(request, admin, 'test-admin/plan/fetch')).data).toMatchObject(plans)
  expect((await get(request, user, 'user/plan/fetch?id=2')).data).toMatchObject(plans[1]!)
})

test('baseline: order history, detail and status agree on the completed fixture', async ({ request }) => {
  const user = await login(request, 2)
  const query = '?trade_no=' + purchase.trade_no
  const orders = (await get(request, user, 'user/order/fetch?status=3')).data
  expect(orders).toMatchObject([purchase])
  expect(orders[0]).not.toHaveProperty('user_id')
  expect(orders[0]).not.toHaveProperty('id')
  expect((await get(request, user, 'user/order/detail' + query)).data).toMatchObject(purchase)
  expect(await get(request, user, 'user/order/check' + query)).toEqual({ data: purchase.status })
})

test('baseline: validation and business errors remain JSON and do not create an order', async ({ request }) => {
  const user = await login(request, 2)
  const invalid = await request.post('/api/v1/user/order/save', {
    headers: { Authorization: user, Accept: 'application/json' }, data: {}, maxRedirects: 0,
  })
  expect(invalid.status()).toBe(422)
  expect(invalid.headers()['content-type']).toContain('application/json')
  expect(await invalid.json()).toMatchObject({
    message: expect.any(String),
    errors: { plan_id: [expect.any(String)], period: [expect.any(String)] },
  })
  // This is the existing business error status. Changing it needs a separate API migration.
  const missing = await get(request, user, 'user/plan/fetch?id=99999', 500)
  expect(missing).toEqual({ message: expect.stringMatching(/\S/) })
  expect((await get(request, user, 'user/order/fetch')).data).toMatchObject([purchase])
})
