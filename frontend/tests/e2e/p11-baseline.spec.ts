import { expect, test, type Page } from '@playwright/test'
import { customer } from './customer'
import { isolate, origin, signIn, state } from './session'

// P11.0 characterization. Replace baseline expectations with the new contract as
// each phase lands. A different route, fallback UI or missing asset isn't a pass.
const login = '/api/v1/passport/auth/login'
const loginButton = 'button.font-w400, [data-testid=login-submit]'
const expiryApi = '**/test-admin/user/getUserInfoById?*'
const saveUser = '**/test-admin/user/update'
type Panel = 'admin' | 'user'
type UI = 'legacy' | 'preview'
const path = (panel: Panel, ui: UI, route: string) =>
  (panel === 'admin' ? '/test-admin' : '/') + '?ui=' + ui + '#/' + route

test.beforeEach(async ({ page, request }) => {
  await state(request)
  await isolate({ page })
  // Intercept all writes in the browser. Only the runner's test login uses
  // real credentials, via the separate APIRequestContext.
  await page.route('**/api/**', route => route.request().method() === 'GET' ? route.fallback() : route.abort())
})
test.use({ locale: 'en-US', reducedMotion: 'reduce', timezoneId: 'America/New_York' })

async function visit(page: Page, panel: Panel, ui: UI, route: string) {
  const problems: string[] = []
  const scripts = new Set<string>()
  page.on('pageerror', e => problems.push(e.name))
  page.on('response', r => {
    const url = new URL(r.url())
    if (url.pathname.endsWith('/umi.js')) scripts.add('legacy')
    if (url.pathname.startsWith('/build/v2board/') && url.pathname.endsWith('.js')) scripts.add('preview')
    if (r.status() >= 400 && !(url.pathname === login && r.status() === 500)) {
      problems.push(r.status() + ' ' + url.pathname)
    }
  })
  page.on('console', m => {
    if (!['warning', 'error'].includes(m.type())) return
    // Chromium logs the simulated login rejection even when the form handles it.
    if (m.location().url === origin + login && m.text().includes('500')) return
    problems.push(m.type() + ' ' + m.location().url.split('?')[0])
  })
  const url = path(panel, ui, route)
  expect((await page.goto(url))?.status()).toBe(200)
  return async () => {
    await expect(page).toHaveURL(origin + url)
    await expect(page).toHaveTitle(/\S/)
    await expect(page.locator('vite-error-overlay, #webpack-dev-server-client-overlay')).toHaveCount(0)
    expect([...scripts]).toEqual([ui])
    expect(problems).toEqual([])
  }
}

test('P11.2 shared login validation before authentication', async ({ request }) => {
  // No credentials. These fields fail validation before authentication.
  for (const [locale, message] of [
    ['en-US', 'Email can not be empty'], ['zh-CN', '邮箱不能为空'],
    ['fa-IR', 'ایمیل را وارد کنید.'], ['ru-RU', 'Введите адрес электронной почты.'], ['', 'Email can not be empty'],
  ] as const) {
    const result = await request.post(login, {
      data: {}, maxRedirects: 0, headers: { Accept: 'application/json', ...(locale && { 'Content-Language': locale }) },
    })
    expect(result.status()).toBe(422)
    expect((await result.json()).errors.email).toEqual([message])
  }
})

for (const panel of ['admin', 'user'] as const) {
  test('P11.1 keep the selected language on a preview load failure ' + panel, async ({ page }) => {
    const url = path(panel, 'preview', 'login')
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.name))
    // Conflicting preferences in one browser must not bleed across the fallback.
    await page.context().addCookies([{ url: origin, name: 'i18n', value: 'zh-CN' }])
    await page.goto('/api/v1/health')
    await page.evaluate(() => localStorage.setItem('v2board.admin.locale', 'fa-IR'))
    let blocked = 0
    await page.route('**/build/v2board/' + panel + '/main-*.js', route => {
      blocked++
      return route.abort()
    })
    await page.goto(url)
    await expect(page).toHaveURL(origin + path(panel, 'legacy', 'login'))
    await expect(page.locator('input[type=password]')).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang', panel === 'admin' ? 'fa-IR' : 'zh-CN')
    await expect(page.locator('html')).toHaveAttribute('dir', panel === 'admin' ? 'rtl' : 'ltr')
    await expect(page.locator('script[src*="/umi.js"]')).toHaveCount(1)
    expect(blocked).toBe(1)
    await expect(page).toHaveTitle(/\S/)
    await expect(page.locator('vite-error-overlay, #webpack-dev-server-client-overlay')).toHaveCount(0)
    expect(errors).toEqual([])
  })

  for (const ui of ['legacy', 'preview'] as const) {
    test('P11.1 unsupported Russian preference and localized sign-in ' + panel + ' ' + ui, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.context().addCookies([{ url: origin, name: 'i18n', value: 'ru-RU' }])
      await page.goto('/api/v1/health')
      await page.evaluate(() => {
        localStorage.setItem('v2board.admin.locale', 'ru-RU')
        localStorage.setItem('umi_locale', 'ru-RU')
      })
      const finish = await visit(page, panel, ui, 'login')
      const html = page.locator('html')
      await expect(page.locator('input[type=password]')).toBeVisible()
      await expect(html).toHaveAttribute('lang', 'en-US')
      if (panel === 'user' && ui === 'legacy') {
        await page.locator('.v2board-login-i18n-btn').click()
        await page.locator('.ant-dropdown-menu-item').filter({ hasText: 'فارسی' }).click()
      } else {
        const picker = panel === 'admin' ? page.locator('.admin-language select') : page.getByTestId('user-language')
        await picker.selectOption('fa-IR')
      }
      await expect(html).toHaveAttribute('lang', 'fa-IR')
      await expect(html).toHaveAttribute('dir', 'rtl')
      await page.route(origin + login, route => route.fulfill({ status: 500, json: { message: 'Incorrect email or password' } }))
      await page.locator('input[type=text]').first().fill('reader@example.test')
      await page.locator('input[type=password]').fill('test-only')
      const submitted = page.waitForRequest(origin + login)
      await page.locator(loginButton).first().click()
      // The compiled admin bundle still sends English until the legacy UI integration.
      const headers = (await submitted).headers()
      expect(headers['content-language']).toBe(panel === 'admin' && ui === 'legacy' ? 'en-US' : 'fa-IR')
      if (ui === 'preview') expect(headers['x-v2board-panel']).toBe(panel)
      const error = page.locator('[role=alert], .ant-message-notice-content, .ant-notification-notice').first()
      await expect(error).toBeVisible()
      await expect(error).toContainText(/ایمیل|Incorrect email/)
      await finish()
    })
  }
}

for (const ui of ['legacy', 'preview'] as const) {
  test('P11.4 system settings write boundary ' + ui, async ({ page, request }) => {
    await signIn(request, page)
    const saves: string[] = []
    await page.route('**/test-admin/config/save', async route => {
      saves.push(route.request().postDataJSON().app_name)
      await route.fulfill({ json: { data: true } })
    })
    const finish = await visit(page, 'admin', ui, 'config/system')
    const input = ui === 'preview' ? page.getByTestId('system-app_name') : page.getByPlaceholder('Enter the site name')
    await expect(input).toHaveValue(/\S/)
    const initial = await input.inputValue()
    expect(saves).toEqual([])
    await input.fill('P11 unsaved')
    if (ui === 'legacy') {
      // No language/time settings exist yet. The current Site pane autosaves.
      await expect.poll(() => saves).toEqual(['P11 unsaved'])
    } else {
      await page.getByTestId('system-cancel').click()
      await expect(input).toHaveValue(initial)
      expect(saves).toEqual([])
    }
    await finish()
  })

  test('P11.5 customer order rendered in browser time ' + ui, async ({ page, request }) => {
    await customer(request, page, 2)
    // Same instant, different dates. The current UI follows the browser.
    const instant = 1797627600
    const tehran = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Tehran', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(instant * 1000))
    expect(Object.fromEntries(tehran.map(p => [p.type, p.value]))).toMatchObject({ day: '19', hour: '00', minute: '30' })
    await page.route('**/user/order/fetch', route => route.fulfill({ json: { data: [{
      trade_no: 'P11-TIME', plan: { name: 'Demo Premium' }, status: 3, period: 'month_price',
      created_at: instant, total_amount: 1000, handling_amount: 0,
    }] } }))
    const finish = await visit(page, 'user', ui, 'order')
    const row = page.locator('.ant-table-body tr').filter({ hasText: 'P11-TIME' })
    await expect(row).toContainText('2026/12/18 16:00')
    await finish()
  })

  for (const edit of [false, true]) {
    const scenario = edit ? 'change day across the Tehran date boundary' : 'leave the second 01:30 unchanged'
    test('P11.5 expiry: ' + scenario + ' ' + ui, async ({ page, request }) => {
      await signIn(request, page)
      // Both 05:30 and 06:30 UTC render as 01:30 in New York on Nov 1.
      const original = Date.parse(edit ? '2026-12-18T21:00:15Z' : '2026-11-01T06:30:00Z') / 1000
      await page.route(expiryApi, async route => {
        const response = await route.fetch({ maxRedirects: 0 })
        const body = await response.json()
        body.data.expired_at = original
        await route.fulfill({ response, json: body })
      })
      await page.route(saveUser, route => route.fulfill({ json: { data: true } }))
      const finish = await visit(page, 'admin', ui, 'user')
      if (ui === 'legacy') {
        await page.locator('.ant-table-tbody .ant-dropdown-trigger:visible').first().click()
        await page.locator('.ant-dropdown:visible .ant-dropdown-menu-item').filter({ hasText: 'Edit' }).first().click()
        const date = page.locator('.ant-drawer-open .ant-calendar-picker-input')
        await expect(date).toHaveValue(edit ? '2026-12-18' : '2026-11-01')
        if (edit) {
          await date.click()
          await page.locator('.ant-calendar-date-panel .ant-calendar-cell').filter({ hasText: /^19$/ }).click()
          await expect(date).toHaveValue('2026-12-19')
        }
      } else {
        await page.getByTestId('user-row-actions').first().click()
        await page.getByTestId('user-edit').click()
        const date = page.locator('#user-expired_at')
        await expect(date).toHaveValue(edit ? '2026-12-18T16:00:15' : '2026-11-01T01:30')
        if (edit) await date.fill('2026-12-19T16:00:15')
      }
      const submitted = page.waitForRequest(saveUser)
      await page.locator('.ant-drawer-open .v2board-drawer-action .ant-btn-primary, [form=edit-user]').first().click()
      const seconds = Number((await submitted).postDataJSON().expired_at)
      await finish()
      const expected = edit ? original + 86400 : original
      expect(seconds).toBe(expected)
    })
  }
}
