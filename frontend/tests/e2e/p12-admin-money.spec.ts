import { expect, test, type Page } from '@playwright/test'
import { api, btn, path, saved } from './admin'
import { isolate, rows, signIn } from './session'

test.use({ timezoneId: 'UTC' })
test.beforeEach(isolate)

async function capture(page: Page, name: string) {
  if (process.env.P124_CAPTURE) await page.screenshot({
    path: process.env.P124_CAPTURE + '/' + name + '.png', animations: 'disabled',
  })
}

test('P12.4 a cleared symbol keeps plans editable and the saved currency visible', async ({ request, page }) => {
  const token = await signIn(request, page)
  const site = async () => (await api(request, token, 'test-admin/config/fetch?key=site')).site
  const { currency, currency_symbol } = await site()
  try {
    await api(request, token, 'test-admin/config/save', { currency: 'EUR', currency_symbol: null })
    expect(await site()).toMatchObject({ currency: 'EUR', currency_symbol: null })
    await page.goto(path('plan'))
    const row = rows(page).filter({ hasText: 'Demo Basic' })
    await expect(row.or(page.getByRole('alert')).first()).toBeVisible()
    await capture(page, 'plan')
    await expect(row).toBeVisible()
    const edit = async () => {
      await row.getByTestId('plan-actions').click()
      await btn(page, 'plan-edit').click()
      await expect(btn(page, 'plan-drawer').locator('.ant-divider-inner-text bdi')).toHaveText('EUR')
    }
    await edit()
    const price = page.locator('[name=month_price]')
    const original = await price.inputValue()
    for (const value of ['12.34', original]) {
      await price.fill(value)
      const data = await saved(page, 'plan/save', 'plan-save')
      expect(data.month_price).toBe(Math.round(Number(value) * 100))
      await expect(btn(page, 'plan-drawer')).toHaveCount(0)
      await page.reload()
      await edit()
      await expect(price).toHaveValue(value)
      if (value === '12.34') await capture(page, 'price')
    }
  } finally {
    await api(request, token, 'test-admin/config/save', { currency, currency_symbol })
  }
})

test('P12.4 order amount and commission keep the site unit after reopening', async ({ request, page }) => {
  const token = await signIn(request, page)
  const { currency, currency_symbol } = (await api(request, token, 'test-admin/config/fetch?key=site')).site
  try {
    await api(request, token, 'test-admin/config/save', { currency: 'EUR', currency_symbol: '€' })
    await page.goto(path('order'))
    const row = page.locator('tbody tr').filter({ has: page.locator('[aria-label="E2E-COMPLETE-001"]') })
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 })
      await page.reload()
      await row.getByTestId('order-detail').click()
      const details = page.getByRole('dialog')
      await expect(details).toContainText('10.00')
      await expect(details).toContainText('2023-11-14 22:13:20')
      await capture(page, 'order-' + width)
      for (const amount of ['10.00 EUR', '1.00 EUR']) {
        await expect(details).toContainText(amount)
        await expect(row).toContainText(amount)
      }
      await page.keyboard.press('Escape')
      await row.getByTestId('commission-action').click()
      await btn(page, 'order-1').click()
      await expect(btn(page, 'confirm-dialog')).toContainText('1.00 EUR')
      await btn(page, 'confirm-cancel').click()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    }
  } finally {
    await api(request, token, 'test-admin/config/save', { currency, currency_symbol })
  }
})

test('P12.4 dashboard and order use the symbol alone if the code was cleared', async ({ request, page }) => {
  const token = await signIn(request, page)
  const { currency, currency_symbol } = (await api(request, token, 'test-admin/config/fetch?key=site')).site
  try {
    await api(request, token, 'test-admin/config/save', { currency: null, currency_symbol: '€' })
    await page.goto(path('dashboard'))
    await expect(page.locator('.v2board-stats-bar').first()).toContainText('€')
    let reads = 0
    page.on('request', req => { if (req.url().endsWith('/config/fetch?key=site')) reads++ })
    await page.goto(path('order'))
    await expect(page.locator('tbody').first()).toContainText('10.00 €')
    await btn(page, 'order-add').click()
    await expect(btn(page, 'confirm-dialog')).toContainText('€')
    await expect(page.locator('select[name=plan_id]')).toBeEnabled()
    expect(reads).toBe(1)
    await btn(page, 'confirm-cancel').click()
    await page.goto(path('user'))
    await page.locator('tbody tr').filter({ hasText: 'sample2@example.test' }).getByTestId('user-row-actions').click()
    await btn(page, 'user-assign').click()
    await expect(btn(page, 'confirm-dialog')).toContainText('€')
    await btn(page, 'confirm-cancel').click()
  } finally {
    await api(request, token, 'test-admin/config/save', { currency, currency_symbol })
  }
})
