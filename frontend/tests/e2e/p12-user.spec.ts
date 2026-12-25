import { test, expect, type Page } from '@playwright/test'
import { api } from './admin'
import { customer, fillAccount, legacy, preview } from './customer'
import { isolate, origin, state } from './session'

test.use({ reducedMotion: 'reduce', locale: 'en-US', timezoneId: 'UTC', extraHTTPHeaders: {
  'X-E2E-Panel-Language': 'enabled', 'X-E2E-Panel-Time': 'enabled', 'X-E2E-Panel-Account': 'enabled',
} })
test.beforeEach(isolate)

async function capture(page: Page, name: string) {
  if (process.env.P125_CAPTURE) await page.screenshot({path: process.env.P125_CAPTURE + '/' + name + '.png', animations:'disabled'})
}

if (process.env.P12_USER === '1') {
  test('P12.5 reset a disposable password and enter the dashboard after a reload', async ({ request, page }) => {
    await state(request)
    const email = 'sample5@example.test'
    const changed = process.env.E2E_PASSWORD! + 'a'
    await page.goto(preview + 'forgetpassword')
    await fillAccount(page, 'forget', email)
    await page.getByTestId('forget-code').fill('123456')
    await page.getByTestId('forget-password').fill(changed)
    await page.getByTestId('forget-confirm').fill(changed)
    await page.getByTestId('forget-submit').click()
    await expect(page.getByTestId('login-submit')).toBeEnabled()
    await page.getByTestId('login-email').fill(email)
    await page.getByTestId('login-password').fill(changed)
    await page.getByTestId('login-submit').click()
    await expect(page.getByTestId('dashboard-usage')).toBeVisible()
    await page.reload()
    await expect(page.getByTestId('dashboard-usage')).toBeVisible()
    await expect(page).toHaveURL(origin + preview + 'dashboard')
  })

  test('P12.5 read usage and an article, generate just one invitation and reload', async ({ request, page }) => {
    const token = await customer(request, page, 6)
    await page.setViewportSize({width:390,height:844})
    await page.goto(preview + 'traffic')
    const cells = page.getByTestId('user-traffic').locator('tbody td')
    for (let i = 0; i < 2; i++) {
      if (i) await page.reload()
      await expect(cells.last()).toHaveText('3.00 MB')
      await expect(cells.nth(1)).toHaveText('1024.00 KB')
      await expect(cells.nth(2)).toHaveText('2.00 MB')
    }
    await page.goto(preview + 'knowledge')
    await expect(page.getByTestId('knowledge-open')).toContainText('P12 help')
    await page.getByTestId('knowledge-open').click()
    await expect(page.getByTestId('knowledge-article')).toContainText('P12 article text')
    await page.reload()
    await expect(page.getByTestId('knowledge-open')).toContainText('P12 help')
    await page.goto(preview + 'invite')
    const codes = async () => (await api(request, token, 'user/invite/fetch')).codes
    expect(await codes()).toHaveLength(0)
    await page.getByTestId('invite-generate').click()
    await expect(page.getByTestId('invite-copy')).toHaveCount(1)
    const issued = await codes()
    expect(issued).toHaveLength(1)
    await page.reload()
    await expect(page.getByTestId('invite-copy')).toHaveCount(1)
    expect(await codes()).toEqual(issued)
  })

  test('P12.5 standalone QR, delayed provider result and authoritative order on return', async ({ request, page }) => {
    const token = await customer(request, page, 2)
    const base = '/paytaro-qr/pay.php'
    const id = '00000000-0000-4000-8000-000000000125'
    const invalid = await request.get(base + '?uuid=invalid')
    expect(invalid.status()).toBe(400)
    const missing = await request.get(base + '?uuid=' + id.slice(0,-1) + '6')
    expect(missing.status()).toBe(404)
    const status = await request.get(base + '?action=status&uuid=' + id)
    expect(status.headers()['cache-control']).toContain('no-store')
    expect(await status.json()).toMatchObject({ status: 'PAID', return_url: preview + 'order/P12-QR-001' })
    await page.setViewportSize({width:390,height:844})
    let polls = 0
    await page.route(origin + base + '?action=status&uuid=' + id, async route => {
      if (++polls === 1) return route.fulfill({ json: { status: null } })
      await route.continue()
    })
    const url = origin + base + '?uuid=' + id
    const response = await page.goto(url)
    expect(response?.status()).toBe(200)
    expect(response?.headers()['cache-control']).toContain('no-store')
    await expect(page).toHaveURL(url)
    await expect(page).toHaveTitle(/Offline test/)
    await expect(page.locator('#paytaro-qr .pqr-big')).toContainText('1.75 TEST')
    await expect(page.locator('.pqr-field code').last()).toHaveText('local-test-only')
    await expect(page.locator('.pqr-qr svg')).toBeVisible()
    await capture(page, 'qr')
    await expect(page.locator('.pqr-ok')).toBeVisible({timeout:8000})
    await expect(page).toHaveURL(origin + preview + 'order/P12-QR-001')
    expect(polls).toBe(2)
    await expect(page.getByTestId('order-status')).toHaveAttribute('data-status', '0')
    expect(await api(request, token, 'user/order/detail?trade_no=P12-QR-001')).toMatchObject({
      status: 0, total_amount: 1234, paid_at: null,
    })
  })

  test('P12.5 localize the estimate and preserve prices at mobile widths', async ({ request, page }) => {
    await customer(request, page, 7)
    await page.setViewportSize({width:390,height:844})
    for (const [language, member] of [
      ['fa-IR','تخفیف عضویت'], ['ru-RU','Скидка участника'], ['zh-CN','会员折扣'], ['en-US','Membership discount'],
    ] as const) {
      await page.evaluate(value => localStorage.setItem('v2board.user.language.v1', value), language)
      await page.goto(preview + 'plan/3')
      await page.reload()
      await expect(page.getByTestId('plan-member')).toContainText(member)
      await expect(page.getByTestId('plan-wallet')).toContainText('45.00')
      await expect(page.getByTestId('plan-total')).toContainText('111065.98')
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
      if (language === 'fa-IR') {
        await page.getByTestId('plan-submit').scrollIntoViewIfNeeded()
        await capture(page, 'mobile')
      }
    }
  })

  test('P12.5 legacy fallback shows the same quote without placing an order', async ({ request, page }) => {
    const token = await customer(request, page, 7)
    // Simulate arriving from an older dashboard snapshot with an empty wallet.
    const account = await api(request, token, 'user/info')
    await page.route('**/user/info', r => r.fulfill({ json: { data: { ...account, balance: 0 } } }), { times: 1 })
    await page.goto(legacy + 'dashboard')
    await expect(page.locator('.progress').first()).toBeVisible()
    await page.goto(legacy + 'plan/3')
    const total = page.locator('#cashier .text-light > h1')
    await expect(total).toHaveText('¥ 111065.98 CNY')
    await page.reload()
    await expect(total).toHaveText('¥ 111065.98 CNY')
    const code = page.locator('.v2board-input-coupon')
    await expect(code).toHaveAttribute('aria-describedby', 'coupon-hint')
    await code.fill('P12SAVE')
    const checked = page.waitForResponse(origin + '/api/v1/user/coupon/check')
    await code.press('Enter')
    expect((await checked).status()).toBe(200)
    await expect(page.locator('.coupon-hint')).toContainText('applied')
    await expect(total).toHaveText('¥ 98720.32 CNY')
    await expect(page.locator('.estimate-member')).toContainText('Membership discount')
    await expect(page.locator('.estimate-member')).toContainText('12345.66')
    await expect(page.locator('.estimate-wallet')).toContainText('45.00')
    await capture(page, 'legacy')
    await code.fill('')
    await expect(total).toHaveText('¥ 111065.98 CNY')
    await expect(page.locator('.estimate-member')).toContainText('12345.67')
    expect(await api(request, token, 'user/order/fetch')).toHaveLength(0)
    expect((await api(request, token, 'user/info')).balance).toBe(4500)
  })

  test('P12.5 match combined discounts, debit once and refund the exact wallet amount', async ({ request, page }) => {
    const token = await customer(request, page, 6)
    const account = () => api(request, token, 'user/info')
    const orders = () => api(request, token, 'user/order/fetch')
    const before = await account()
    expect(before).toMatchObject({ balance: 4500, discount: 10, plan_id: 3 })
    expect(await orders()).toHaveLength(0)
    const writes: string[] = []
    page.on('request', req => {
      if (req.method() === 'POST' && req.url().includes('/user/order/')) writes.push(new URL(req.url()).pathname)
    })
    await page.goto(preview + 'plan/3')
    await page.reload()
    await page.getByTestId('plan-coupon').fill('P12SAVE')
    await page.getByTestId('plan-apply').click()
    await expect(page.getByTestId('plan-discount')).toContainText('P12 offer')
    await expect(page.getByTestId('plan-member')).toContainText('10%')
    await expect(page.getByTestId('plan-discount')).toContainText('24691.33')
    await expect(page.getByTestId('plan-wallet')).toContainText('45.00')
    const total = page.getByTestId('plan-total')
    await capture(page, 'estimate')
    const estimate = await total.innerText()
    const saved = page.waitForResponse(origin + '/api/v1/user/order/save')
    await page.getByTestId('plan-submit').evaluate((b: HTMLButtonElement) => { b.click(); b.click() })
    const response = await saved
    expect(response.status()).toBe(200)
    const trade = (await response.json()).data
    await expect(page).toHaveURL(origin + preview + 'order/' + trade)
    await page.reload()
    await expect(page.getByTestId('order-status')).toHaveAttribute('data-status', '0')
    // Round the combined 20% once. Rounding each 10% separately would over-credit one cent.
    const expected = { total_amount: 9872032, discount_amount: 2469133, balance_amount: 4500 }
    const detail = () => api(request, token, 'user/order/detail?trade_no=' + trade)
    expect(await detail()).toMatchObject({ ...expected, status: 0 })
    expect(await orders()).toHaveLength(1)
    expect((await account()).balance).toBe(0)
    await expect(page.getByTestId('order-amount')).toContainText('98720.32')
    await expect(page.getByTestId('order-discount')).toContainText('24691.33')
    await expect(page.getByTestId('order-balance')).toContainText('45.00')
    await capture(page, 'invoice')
    expect.soft(estimate).toBe(await page.getByTestId('order-amount').innerText())
    // A replacement requires confirmation and releases the first order's wallet hold.
    // Viewing this estimate must leave the original pending and the balance untouched.
    await page.goto(preview + 'plan/3')
    await expect(page.getByTestId('plan-refund')).toContainText('cancel the pending order')
    await expect(page.getByTestId('plan-total')).toContainText('111065.98')
    await page.goto(legacy + 'plan/3')
    await expect(page.locator('#cashier .text-light > h1')).toHaveText('¥ 111065.98 CNY')
    expect((await account()).balance).toBe(0)
    expect((await detail()).status).toBe(0)
    await page.goto(preview + 'order/' + trade)
    await page.getByTestId('order-cancel').click()
    await page.getByTestId('order-cancel-confirm').click()
    await expect(page.getByTestId('order-status')).toHaveAttribute('data-status', '2')
    await page.reload()
    await expect(page.getByTestId('order-status')).toHaveAttribute('data-status', '2')
    expect(await detail()).toMatchObject({ ...expected, status: 2 })
    expect(await account()).toMatchObject({ balance: before.balance, expired_at: before.expired_at, plan_id: before.plan_id })
    expect(writes).toEqual(['/api/v1/user/order/save', '/api/v1/user/order/cancel'])
  })
}
