import { expect, test, type Page } from '@playwright/test'
import { customer, legacy, preview, respond } from './customer'
import { isolate, origin } from './session'

test.beforeEach(isolate)
test.use({ viewport: { width: 320, height: 700 }, reducedMotion: 'reduce', screenshot: 'on' })

const plan = {
  id: 1, name: 'Premium', show: 1, renew: 1, transfer_enable: 30, capacity_limit: null, content: '30 GB',
  month_price: 1250, quarter_price: 3200, half_year_price: null, year_price: null,
  two_year_price: null, three_year_price: null, onetime_price: null,
}
const invoice = {
  trade_no: 'ORDER-2026-001', period: 'month_price', plan, plan_id: 1, status: 0, type: 1,
  total_amount: 1250, balance_amount: 0, created_at: 1700000000, updated_at: 1700000000,
}

async function setup(page: Page, locale = 'fa-IR', currency = 'EUR', currency_symbol = '€') {
  await page.context().addCookies([{ url: origin, name: 'i18n', value: locale }])
  await respond(page, 'user/comm/config', { currency, currency_symbol })
  await respond(page, 'user/plan/fetch?id=1', plan)
  const writes: string[] = []
  page.on('request', request => {
    if (request.method() !== 'GET') writes.push(new URL(request.url()).pathname.split('/').pop()!)
  })
  // Only test-local route handlers below may accept writes.
  await page.route('**/api/**', route =>
    route.request().method() === 'GET' ? route.fallback() : route.abort())
  return writes
}

async function fits(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
}

for (const ui of [legacy, preview]) {
  const name = ui === legacy ? 'legacy' : 'preview'
  for (const [locale, currency, symbol] of [['fa-IR', 'EUR', '€'], ['en-US', 'CNY', '¥']] as const) {
    test(`P10 F07 order history matches the invoice ${name} ${locale}`, async ({ page, request }) => {
      await customer(request, page)
      const writes = await setup(page, locale, currency, symbol)
      const rows = [
        { ...invoice, status: 3, total_amount: 0 },
        { ...invoice, status: 3, trade_no: 'PAID-2', total_amount: 1234, handling_amount: 15 },
      ]
      const prices = [symbol + ' 0.00 ' + currency, symbol + ' 12.49 ' + currency]
      await respond(page, 'user/order/fetch', rows)
      await respond(page, 'user/order/getPaymentMethod', [])
      for (const row of rows) {
        await respond(page, 'user/order/detail?trade_no=' + row.trade_no, row)
        await respond(page, 'user/order/check?trade_no=' + row.trade_no, row.status)
      }
      await page.goto(ui + 'order')
      for (const width of [320, 768, 1440]) {
        await page.setViewportSize({ width, height: 800 })
        const cells = page.locator('#main-container .ant-table-body tbody tr td:nth-child(3), .am-list-extra > div:first-child')
        await expect(cells).toHaveText(prices)
        for (const cell of await cells.all()) await expect(cell).toBeInViewport({ ratio: 1 })
        await fits(page)
      }
      await page.setViewportSize({ width: 320, height: 700 })
      for (const [index, row] of rows.entries()) {
        await page.goto(ui + 'order/' + row.trade_no)
        const amount = page.locator('.order-amount > span:last-child, [data-testid=order-amount]')
        await expect(amount).toHaveText(prices[index]!)
        await amount.scrollIntoViewIfNeeded()
        await expect(amount).toBeInViewport({ ratio: 1 })
        expect(await amount.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
        await fits(page)
      }
      expect(writes).toEqual([])
    })
  }

  test(`P10.5 coupon editing removes stale savings ${name}`, async ({ page, request }) => {
    await customer(request, page)
    const writes = await setup(page)
    await respond(page, 'user/order/fetch', [])
    await page.route('**/user/coupon/check', route => {
      expect(route.request().postDataJSON().code).toBe('VIP')
      return route.fulfill({ json: { data: {
        id: 7, type: 2, value: 20, name: 'VIP offer', code: 'VIP', limit_period: ['month_price'],
      } } })
    })
    await page.goto(ui + 'plan/1')
    const code = page.locator('.v2board-input-coupon')
    const submit = page.locator('#cashier .text-light > button.btn-block').last()
    const total = page.locator('#cashier .text-light > h1')
    await expect(code).toHaveAccessibleName('کد تخفیف')
    await code.fill(' VIP ')
    await expect(submit).toBeDisabled()
    await code.press('Enter')
    await expect(total).toHaveText('€ 10.00 EUR')
    await expect(page.locator('.coupon-hint')).toContainText('اعمال شد')
    await expect(submit).toBeEnabled()
    await fits(page)
    if (ui === legacy) {
      await page.locator('#cashier .v2board-select').nth(1).click()
      await expect(submit).toBeDisabled()
      await expect(page.locator('.coupon-hint')).toContainText('برای این دوره معتبر نیست')
      await expect(total).toHaveText('€ 32.00 EUR')
      await page.locator('#cashier .v2board-select').first().click()
    }
    await code.fill('NEW')
    await expect(submit).toBeDisabled()
    await expect(total).toHaveText('€ 12.50 EUR')
    await code.clear()
    await expect(submit).toBeEnabled()
    expect(writes).toEqual(['check'])
  })

  test(`P10.5 coupon estimate caps and rounds the discount before subtraction ${name}`, async ({ page, request }) => {
    await customer(request, page)
    const writes = await setup(page)
    await respond(page, 'user/order/fetch', [])
    await page.route('**/user/coupon/check', route => {
      const code = route.request().postDataJSON().code
      const offer = code === 'FREE' ? { type: 1, value: 2000 } : { type: 2, value: 5 }
      return route.fulfill({ json: { data: { id: 8, name: 'Offer', code, ...offer } } })
    })
    await page.goto(ui + 'plan/1')
    const code = page.getByRole('textbox', { name: 'کد تخفیف' })
    const total = page.locator('#cashier .text-light > h1')
    const prices = page.locator('#cashier .text-light .col-4')
    for (const [value, discount, amount] of [['FREE', '12.50', '0.00'], ['ROUND', '0.63', '11.87']] as const) {
      await code.fill(value)
      await code.press('Enter')
      await expect(prices).toHaveText(['€12.50', '-€' + discount])
      await expect(total).toHaveText('€ ' + amount + ' EUR')
    }
    await code.clear()
    await expect(total).toHaveText('€ 12.50 EUR')
    await expect(prices).toHaveText(['€12.50'])
    expect(writes).toEqual(['check', 'check'])
  })

  test(`P10 F08 dismiss previous order without a write ${name}`, async ({ page, request }) => {
    await customer(request, page)
    const writes = await setup(page)
    await respond(page, 'user/order/fetch', [invoice])
    // Catch even transient focus on the destructive action during mount.
    await page.addInitScript(() => {
      document.addEventListener('focusin', event => {
        if (event.target instanceof HTMLElement && event.target.matches('.ant-modal-confirm .ant-btn-primary')) {
          event.target.dataset.receivedFocus = 'true'
        }
      })
    })
    for (const dismiss of ['Escape', 'Enter', 'click']) {
      await page.goto(ui + 'plan/1')
      await page.locator('#cashier .text-light > button.btn-block').last().click()
      const modal = page.locator('.ant-modal-confirm')
      await expect(modal.locator('.ant-modal-confirm-title')).toHaveText('سفارش پرداخت‌نشده دارید')
      await expect(modal.locator('bdi')).toHaveText(invoice.trade_no)
      const action = modal.getByRole('button', { name: 'لغو سفارش قبلی و ادامه' })
      const back = modal.getByRole('button', { name: 'بازگشت به سفارش‌های من' })
      await expect(back).toBeFocused()
      await expect(page.getByRole('dialog')).toHaveAccessibleDescription(/ORDER-2026-001/)
      await expect(action).toBeInViewport({ ratio: 1 })
      await expect(page.locator('.ant-modal-confirm-btns')).toBeInViewport({ ratio: 1 })
      await fits(page)
      await expect(action).not.toHaveAttribute('data-received-focus', 'true')
      if (dismiss === 'click') {
        await page.keyboard.press('Tab')
        await expect(action).toBeFocused()
        await page.keyboard.press('Shift+Tab')
        await expect(back).toBeFocused()
        await back.click()
      } else await page.keyboard.press(dismiss)
      await expect(page).toHaveURL(origin + ui + 'order')
      expect(writes).toEqual([])
    }
  })
}

test.describe('Legacy mobile browser', () => {
  test.use({ userAgent: 'Android Mobile' })

  test('P10 F07 shows the unit on a narrow device', async ({ page, request }) => {
    await customer(request, page)
    const writes = await setup(page)
    await respond(page, 'user/order/fetch', [{ ...invoice, total_amount: 5 }])
    await page.goto(legacy + 'order')
    const price = page.locator('.am-list-extra .order-price')
    await expect(price).toHaveText('€ 0.05 EUR')
    await expect(price).toBeInViewport({ ratio: 1 })
    await fits(page)
    expect(writes).toEqual([])
  })
})

for (const lost of [false, true]) {
  test('P10 F08 delayed previous cancellation, lost response ' + lost, async ({ page, request }) => {
    await customer(request, page)
    const writes = await setup(page, 'en-US')
    let status = 0
    await page.route('**/user/order/fetch', route => route.fulfill({ json: { data: [{ ...invoice, status }] } }))
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    await page.route('**/user/order/cancel', async route => {
      expect(route.request().postDataJSON()).toEqual({ trade_no: invoice.trade_no })
      await gate
      if (lost) return route.abort()
      status = 2
      return route.fulfill({ json: { data: true } })
    })
    await page.route('**/user/order/save', route => route.abort())
    await page.goto(preview + 'plan/1')
    await page.getByTestId('plan-submit').click()
    const button = page.getByTestId('plan-confirm')
    await expect(button).toHaveText('Cancel previous order and continue')
    await button.evaluate((element: HTMLButtonElement) => { element.click(); element.click() })
    await expect(button).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('plan-dialog')).toBeVisible()
    await expect.poll(() => writes).toEqual(['cancel'])
    release()
    await expect(page.getByTestId('plan-recheck')).toBeVisible()
    await expect(page.getByTestId('plan-submit')).toBeDisabled()
    await page.getByTestId('plan-recheck').click()
    await expect(page.getByTestId('plan-submit')).toBeDisabled()
    expect(writes).toEqual(lost ? ['cancel'] : ['cancel', 'save'])
    if (lost) {
      status = 2
      await page.getByTestId('plan-recheck').click()
      await expect(page.getByTestId('plan-submit')).toBeEnabled()
      expect(writes).toEqual(['cancel'])
    }
  })
}

test('P10 F08 an order paid while the dialog is open cannot be canceled', async ({ page, request }) => {
  await customer(request, page)
  const writes = await setup(page)
  let status = 0
  await page.route('**/user/order/fetch', route => route.fulfill({ json: { data: [{ ...invoice, status }] } }))
  await page.goto(preview + 'plan/1')
  await page.getByTestId('plan-submit').click()
  await expect(page.getByTestId('plan-dialog')).toBeVisible()
  status = 3
  await page.getByTestId('plan-confirm').click()
  await expect(page.getByTestId('plan-orders')).toBeVisible()
  expect(writes).toEqual([])
})

test('P10.5 limited coupon can be removed without a second check', async ({ page, request }) => {
  await customer(request, page)
  const writes = await setup(page)
  await respond(page, 'user/order/fetch', [])
  await respond(page, 'user/coupon/check', { id: 8, name: 'Monthly', type: 1, value: 2000, limit_period: ['month_price'] })
  await page.goto(preview + 'plan/1')
  await page.getByTestId('plan-coupon').fill('FREE')
  await page.getByTestId('plan-apply').click()
  await expect(page.getByTestId('plan-total')).toHaveText('€ 0.00 EUR')
  await page.getByTestId('period-quarter_price').check()
  await expect(page.getByTestId('plan-total')).toHaveText('€ 32.00 EUR')
  await expect(page.getByTestId('plan-coupon-error')).toBeVisible()
  await expect(page.getByTestId('plan-submit')).toBeDisabled()
  await page.getByTestId('plan-remove').click()
  await expect(page.getByTestId('plan-coupon')).toHaveValue('')
  await expect(page.getByTestId('plan-submit')).toBeEnabled()
  expect(writes).toEqual(['check'])
})

const unknownMessage = {
  'en-US': 'Payment status unknown. Check the order before paying again.',
  'fa-IR': 'نتیجهٔ پرداخت مشخص نیست. پیش از پرداخت مجدد وضعیت سفارش را بررسی کنید.',
  'ru-RU': 'Статус платежа неизвестен. Перед повторной оплатой проверьте заказ.',
  'zh-CN': '支付状态未知，请在再次付款前查询订单。',
}
for (const [outcome, locale] of [
  ['confirmed', 'fa-IR'], ['refused', 'fa-IR'], ['unknown', 'fa-IR'],
  ['unknown', 'en-US'], ['unknown', 'ru-RU'], ['unknown', 'zh-CN'],
] as const) {
  test('P10.5 payment status after gateway response ' + outcome + ' ' + locale, async ({ page, request }) => {
    await customer(request, page)
    if (outcome === 'unknown') {
      await page.setExtraHTTPHeaders({ 'X-E2E-Panel-Language': 'enabled' })
      await page.evaluate(code => localStorage.setItem('v2board.user.language.v1', code), locale)
    }
    const writes = await setup(page, locale)
    let status = 0
    await respond(page, 'user/order/getPaymentMethod', [
      { id: 1, name: 'Demo', payment: 'Example', handling_fee_percent: 2, handling_fee_fixed: 20 },
    ])
    await page.route('**/user/order/detail?*', route => route.fulfill({ json: { data: {
      ...invoice, status, payment_id: 1, handling_amount: 45,
    } } }))
    await page.route('**/user/order/check?*', route => route.fulfill({ json: { data: status } }))
    await page.route('**/user/order/checkout*', route => {
      if (outcome === 'unknown') return route.abort()
      if (outcome === 'confirmed') status = 3
      return route.fulfill({ json: { type: 2, data: outcome === 'confirmed' } })
    })
    await page.goto(preview + 'order/' + invoice.trade_no)
    const pay = page.getByTestId('order-checkout')
    const result = page.getByTestId('order-status')
    await expect(pay).toBeEnabled()
    await expect(page.getByTestId('order-amount')).toHaveText('€ 12.95 EUR')
    await expect(page.locator('.v2board-order-info').last()).toContainText('€ 12.50 EUR')
    await pay.evaluate((button: HTMLButtonElement) => { button.click(); button.click() })
    if (outcome === 'unknown') {
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await expect(page.getByRole('alert')).toContainText(unknownMessage[locale])
      await fits(page)
      await expect(pay).toBeDisabled()
      await expect(page.getByTestId('order-cancel')).toBeDisabled()
      await page.reload()
      await expect(pay).toBeDisabled()
      status = 3
      await page.getByTestId('order-check').click()
    }
    if (outcome === 'refused') {
      await expect(page.getByRole('alert')).toContainText('پرداخت ناموفق بود')
      await expect(pay).toBeEnabled()
      await expect(result).toHaveAttribute('data-status', '0')
    } else {
      await expect(result).toHaveAttribute('data-status', '3')
      await expect(pay).toHaveCount(0)
    }
    await fits(page)
    expect(writes).toEqual(['checkout'])
  })
}

for (const outcome of ['paid', 'cancel response lost', 'save response lost']) {
  test('P10 F08 legacy double confirmation when ' + outcome, async ({ page, request }) => {
    await customer(request, page)
    const writes = await setup(page)
    let status = 0
    await page.route('**/user/order/fetch', route => route.fulfill({ json: { data: [{ ...invoice, status }] } }))
    await page.route('**/user/order/cancel', route => {
      expect(route.request().postDataJSON().trade_no).toBe(invoice.trade_no)
      if (outcome === 'cancel response lost') return route.abort()
      status = 2
      return route.fulfill({ json: { data: true } })
    })
    await page.route('**/user/order/save', route => route.abort())
    await page.goto(legacy + 'plan/1')
    await page.locator('#cashier .text-light > button.btn-block').last().click()
    const confirm = page.getByRole('button', { name: 'لغو سفارش قبلی و ادامه' })
    await expect(confirm).toBeVisible()
    if (outcome === 'paid') status = 3
    await confirm.evaluate((button: HTMLButtonElement) => { button.click(); button.click() })
    if (outcome === 'paid') {
      await expect(page).toHaveURL(origin + legacy + 'order')
      expect(writes).toEqual([])
    } else {
      await expect(page.locator('.order-uncertain')).toBeVisible()
      await expect(page.locator('#cashier .text-light > button.btn-block').last()).toBeDisabled()
      expect(writes).toEqual(outcome === 'cancel response lost' ? ['cancel'] : ['cancel', 'save'])
    }
  })
}

test('P10.5 legacy lost payment stays read-only across refresh until confirmed', async ({ page, request }) => {
  await customer(request, page)
  const writes = await setup(page)
  let status = 0
  await page.route('**/user/order/detail?*', route => route.fulfill({ json: { data: { ...invoice, status } } }))
  await page.route('**/user/order/check?*', route => route.fulfill({ json: { data: status } }))
  await respond(page, 'user/order/getPaymentMethod', [
    { id: 1, name: 'Demo', payment: 'Example', handling_fee_percent: 2, handling_fee_fixed: 20 },
  ])
  await page.route('**/user/order/checkout*', route => route.abort())
  await page.goto(legacy + 'order/' + invoice.trade_no)
  const pay = page.locator('#cashier .text-light > button.btn-block').last()
  await expect(page.locator('#cashier .text-light > h1')).toHaveText('€ 12.95 EUR')
  await pay.evaluate((button: HTMLButtonElement) => { button.click(); button.click() })
  const warning = page.locator('.order-uncertain')
  await expect(warning).toContainText('وضعیت پرداخت نامشخص است')
  await expect(pay).toBeDisabled()
  await page.reload()
  await expect(warning).toBeVisible()
  await expect(pay).toBeDisabled()
  status = 3
  await expect(page.locator('.ant-result-title')).toHaveText('تکمیل شده', { timeout: 8500 })
  await expect(warning).toHaveCount(0)
  expect(writes).toEqual(['checkout'])
})
