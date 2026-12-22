import { expect, test, type Page } from '@playwright/test'
import { customer } from './customer'
import { isolate, origin } from './session'

test.beforeEach(isolate)
// A subscription or a QR code should never end up in the test artifacts.
test.use({ screenshot: 'off', trace: 'off', video: 'off', reducedMotion: 'reduce' })

// The workflow suite closes its seeded ticket. Keep this suite independent
// of test order by giving the list and the conversation the same open row.
async function openTicket(page: Page, long = false) {
  const ticket = {
    id: 1, user_id: 3, subject: 'Demo ticket' + (long ? ' ' + 'LongSubject'.repeat(16) : ''),
    status: 0, reply_status: 0, level: 1, created_at: 1700000000, updated_at: 1700000000,
  }
  await page.route('**/ticket/fetch*', route => {
    const single = new URL(route.request().url()).searchParams.get('id') === '1'
    const message = [{ id: 1, ticket_id: 1, created_at: 1700000000, is_me: false, message: 'Sample reply' }]
    return route.fulfill({ json: single ? { data: { ...ticket, message } } : { data: [ticket], total: 1 } })
  })
}

async function visit(page: Page, url: string, locale: string, width: number) {
  const issues: string[] = []
  page.on('pageerror', error => issues.push(error.name))
  page.on('console', message => {
    if (['error', 'warning'].includes(message.type())) issues.push(message.type())
  })
  await page.route('**/api/**', route => {
    if (route.request().method() === 'GET') return route.fallback()
    issues.push('Unexpected write')
    return route.abort()
  })
  await page.setViewportSize({ width, height: 800 })
  await page.context().addCookies([{ url: origin, name: 'i18n', value: locale }])
  await page.addInitScript(locale => {
    localStorage.setItem('v2board.admin.locale', locale)
    localStorage.setItem('umi_locale', locale)
  }, locale)
  expect((await page.goto(url))?.status()).toBe(200)
  await expect(page).toHaveTitle(/\S/)
  await expect(page.locator('html')).toHaveAttribute('lang', locale)
  await expect(page.locator('meta[name=viewport]')).not.toHaveAttribute('content', /user-scalable=no|maximum-scale=1/)
  return async () => {
    await expect(page.locator('vite-error-overlay, #webpack-dev-server-client-overlay')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
    expect(issues).toEqual([])
  }
}

test('P10 F14 U05 Escape returns focus to the quick subscription button', async ({ page, request }) => {
  await customer(request, page)
  const url = '/?ui=preview#/dashboard'
  const done = await visit(page, url, 'fa-IR', 390)
  const trigger = page.getByTestId('dashboard-quick')
  await expect(trigger).toBeEnabled()
  await trigger.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByTestId('dashboard-plan')).toBeFocused()
  await expect(page).toHaveURL(origin + url)
  await done()
})

for (const ui of ['preview', 'legacy']) {
  for (const [locale, width] of [['fa-IR', 390], ['en-US', 1280]] as const) {
    test(`P10 F14 keyboard and pointer return from quick subscription ${ui} ${locale}`, async ({ page, request }) => {
      await customer(request, page)
      const done = await visit(page, '/?ui=' + ui + '#/dashboard', locale, width)
      const trigger = page.locator('.v2board-shortcuts-item').nth(1)
      const copy = page.locator('[data-testid=dashboard-copy], .subsrcibe-for-link')
      const qr = page.locator('[data-testid=dashboard-qr], .subscribe-for-qrcode')
      const close = page.locator('.subscription-close:visible')
      await expect(trigger).toHaveAttribute('aria-haspopup', 'dialog')
      await expect(trigger).toBeEnabled()
      await trigger.press('Enter')
      await expect(copy).toBeFocused()
      await expect(close).toHaveAccessibleName(/\S/)
      await page.keyboard.press('Shift+Tab')
      await expect(close).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(copy).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(qr).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page.locator('dialog svg, .ant-modal-body canvas').first()).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(qr).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(trigger).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(page.locator('.v2board-shortcuts-item').nth(2)).toBeFocused()
      await trigger.click()
      await expect(copy).toBeFocused()
      await close.click()
      await expect(trigger).toBeFocused()
      await done()
    })

    for (const panel of ['admin', 'customer']) {
      const admin = panel === 'admin'
      const base = (admin ? '/test-admin' : '/') + '?ui=' + ui + '#/'
      test(`P10 F15 direct ticket back link ${panel} ${ui} ${locale}`, async ({ page, request }) => {
        await customer(request, page, admin ? 0 : 2)
        await openTicket(page, true)
        const done = await visit(page, base + 'ticket/1', locale, width === 390 ? 320 : width)
        const back = page.getByRole('link', { name: /^(Back to tickets|بازگشت به فهرست تیکت‌ها).*Demo ticket/ })
        await expect(back).toBeVisible()
        const arrow = back.locator('.ticket-arrow')
        await expect(arrow).toBeInViewport({ ratio: 1 })
        expect(await arrow.evaluate(el => getComputedStyle(el).transform !== 'none')).toBe(locale === 'fa-IR')
        await expect(page.locator('.js-chat-input')).toHaveAccessibleName(/\S/)
        await page.keyboard.press('Tab')
        await expect(back).toBeFocused()
        await expect(back).toHaveCSS('outline-style', 'solid')
        await done()
        if (locale === 'fa-IR') await page.keyboard.press('Enter')
        else await back.click()
        await expect(page).toHaveURL(origin + base + 'ticket')
        await expect(page.locator('tbody').first()).toContainText('Demo ticket')
        await done()
      })
    }
  }

  for (const panel of ['admin', 'customer']) {
    test(`P10.6 mobile navigation and account disclosure ${panel} ${ui}`, async ({ page, request }) => {
      const admin = panel === 'admin'
      await customer(request, page, admin ? 0 : 1)
      const done = await visit(page, (admin ? '/test-admin' : '/') + '?ui=' + ui + '#/dashboard', 'fa-IR', 320)
      const sidebar = page.locator('#sidebar')
      const toggle = page.locator('#page-header button:has(.fa-bars)')
      const account = page.locator('#page-header button:has(.fa-user-circle)')
      await expect(account).toHaveAccessibleName(/\S/)
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await toggle.press('Enter')
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
      await expect(sidebar.locator(':is(button, a):has(.fa-times-circle)')).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(toggle).toBeFocused()
      await account.press('Space')
      await expect(account).toHaveAttribute('aria-expanded', 'true')
      await page.keyboard.press('Tab')
      await expect(page.locator('#page-header .dropdown-item').first()).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(account).toBeFocused()
      await expect(account).toHaveAttribute('aria-expanded', 'false')
      await page.locator('.skip-main').press('Enter')
      await expect(page.locator('#main-container')).toBeFocused()
      await done()
    })
  }
}

test.describe('Mobile subscription sheet', () => {
  test.use({ userAgent: 'Android Mobile' })
  for (const ui of ['legacy', 'preview']) {
    test('P10 F14 close the bottom sheet on a narrow device ' + ui, async ({ page, request }) => {
      await customer(request, page)
      const done = await visit(page, '/?ui=' + ui + '#/dashboard', 'fa-IR', 320)
      const trigger = page.locator('.v2board-shortcuts-item').nth(1)
      await expect(trigger).toHaveAttribute('aria-haspopup', 'dialog')
      await expect(trigger).toBeEnabled()
      await trigger.press('Space')
      const close = page.locator('.subscription-close:visible')
      await expect(close).toBeInViewport({ ratio: 1 })
      await close.click()
      await expect(trigger).toBeFocused()
      await done()
    })
  }
})

for (const [locale, width] of [['fa-IR', 320], ['en-US', 1440], ['zh-CN', 768]] as const) {
  test(`P10 F16 admin theme, cancellation and logout ${locale}`, async ({ page, request }) => {
    // Set the session only once. An initialization script would sign in again after logout.
    await customer(request, page, 0)
    const url = '/test-admin?ui=preview#/config/system'
    const done = await visit(page, url, locale, width)
    const dark = page.getByTestId('admin-dark')
    const account = page.getByTestId('admin-account')
    const logout = page.getByTestId('admin-logout')
    await expect(dark).toHaveAccessibleName(/\S/)
    await dark.press('Space')
    await expect(dark).toHaveAttribute('aria-pressed', 'true')
    await page.evaluate(() => document.fonts.ready)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-darkreader-mode', 'dynamic')
    await expect(dark).toHaveAttribute('aria-pressed', 'true')
    const input = page.getByTestId('system-app_name')
    await input.fill('Unsaved P10')
    await account.press('Enter')
    await page.keyboard.press('Tab')
    await expect(logout).toBeFocused()
    await expect(logout).toBeInViewport({ ratio: 1 })
    page.once('dialog', dialog => dialog.dismiss())
    await page.keyboard.press('Enter')
    await expect(input).toHaveValue('Unsaved P10')
    await expect(logout).toBeFocused()
    await done()
    page.once('dialog', dialog => dialog.accept())
    await logout.press('Enter')
    await expect(page.getByTestId('login-submit')).toBeVisible()
    expect(await page.evaluate(() => localStorage.getItem('authorization') === null)).toBe(true)
    await page.goto(url)
    await expect(page.getByTestId('login-submit')).toBeVisible()
    await expect(input).toHaveCount(0)
    await done()
  })
}

for (const panel of ['customer', 'admin']) {
  test(`P10.6 closing ticket confirmation never submits ${panel}`, async ({ page, request }) => {
    const admin = panel === 'admin'
    await customer(request, page, admin ? 0 : 2)
    await openTicket(page)
    const done = await visit(page, admin ? '/test-admin?ui=preview#/ticket/1' : '/?ui=preview#/ticket', 'fa-IR', 390)
    const trigger = page.getByTestId('ticket-close').first()
    const dialog = page.getByRole('dialog')
    const cancel = page.getByTestId(admin ? 'confirm-cancel' : 'ticket-cancel')
    const accept = page.getByTestId(admin ? 'confirm-accept' : 'ticket-close-confirm')
    await trigger.press('Enter')
    await expect(dialog).toHaveAccessibleDescription(/Demo ticket/)
    await expect(cancel).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(accept).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(dialog.locator('.ant-modal-close')).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(accept).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    await trigger.click()
    await cancel.click()
    await expect(trigger).toBeFocused()
    await done()
  })
}

test('P10.6 nested plan drawer restores the correct opener at each level', async ({ page, request }) => {
  await customer(request, page, 0)
  const done = await visit(page, '/test-admin?ui=preview#/plan', 'fa-IR', 390)
  const plan = page.getByTestId('plan-add')
  const group = page.getByTestId('group-add')
  await expect(plan).toBeEnabled()
  await plan.press('Enter')
  await group.press('Enter')
  await expect(page.getByTestId('group-dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(group).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(plan).toBeFocused()
  await done()
})

test('P10.6 original language menu supports arrow keys, cancellation and selection', async ({ page, request }) => {
  await customer(request, page)
  const done = await visit(page, '/?ui=legacy#/dashboard', 'fa-IR', 390)
  const trigger = page.getByRole('button', { name: 'زبان' })
  const items = page.getByRole('menuitem')
  await trigger.press('Enter')
  await expect(items.first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(items.nth(1)).toBeFocused()
  await page.keyboard.press('End')
  await expect(items.last()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await trigger.press('ArrowDown')
  await expect(items.first()).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US')
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  await done()
})

for (const panel of ['customer', 'admin']) {
  test(`P10.6 legacy close ticket only after explicit confirmation ${panel}`, async ({ page, request }) => {
    const admin = panel === 'admin'
    await customer(request, page, admin ? 0 : 2)
    await openTicket(page)
    const done = await visit(page, (admin ? '/test-admin' : '/') + '?ui=legacy#/ticket', 'fa-IR', 390)
    const posted: number[] = []
    await page.route('**/ticket/close', route => {
      posted.push(Number(route.request().postDataJSON().id))
      return route.fulfill({ json: { data: true } })
    })
    const trigger = page.locator('.ant-table-body').getByRole('button', { name: 'بستن' }).first()
    const question = page.getByRole('dialog', { name: 'این تیکت بسته شود؟' })
    const cancel = question.getByRole('button', { name: 'انصراف' })
    const accept = question.getByRole('button', { name: 'بستن' })
    await trigger.press('Enter')
    await expect(question).toHaveAccessibleDescription(/#1.*Demo ticket/)
    await expect(cancel).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(accept).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    await trigger.press('Space')
    await cancel.click()
    await expect(trigger).toBeFocused()
    expect(posted).toEqual([])
    await trigger.press('Enter')
    await accept.evaluate((button: HTMLButtonElement) => { button.click(); button.click() })
    await expect(question).toHaveCount(0)
    await expect.poll(() => posted).toEqual([1])
    await done()
  })
}
