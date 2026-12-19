import { expect, test, type Page } from '@playwright/test'
import { isolate, origin, state } from './session'

test.use({ locale: 'zh-CN', timezoneId: 'America/New_York', reducedMotion: 'reduce' })
test.beforeEach(async ({ page, request }) => {
  await state(request)
  await isolate({ page })
})

type Panel = 'admin' | 'user'
type UI = 'legacy' | 'preview'
const url = (panel: Panel, ui: UI) => origin + (panel === 'admin' ? '/test-admin' : '/') + '?ui=' + ui + '#/login'
const picker = (page: Page, panel: Panel) => panel === 'admin'
  ? page.locator('.admin-language select') : page.getByTestId('user-language')

// Only the browser fixture opts in. Leave both service configuration and the public API intact.
async function optIn(page: Page, upgrade = false) {
  await page.route(u => u.origin === origin && ['/', '/test-admin'].includes(u.pathname), async route => {
    const response = await route.fetch({ maxRedirects: 0 })
    const html = await response.text()
    const body = html.replace(/preferences: (\{[^\n]+\}),/, (_, json) => {
      const policy = JSON.parse(json)
      policy.features.language = policy.features.display = true
      policy.readLegacy = policy.display.preserveLegacy = upgrade
      return 'preferences: ' + JSON.stringify(policy) + ','
    })
    expect(body).not.toBe(html)
    await route.fulfill({ response, body })
  })
}

async function open(page: Page, panel: Panel, ui: UI) {
  const address = url(panel, ui)
  expect((await page.goto(address))?.status()).toBe(200)
  await expect(page.locator('input[type=password]')).toBeVisible()
  await expect(page).toHaveURL(address)
  await expect(page).toHaveTitle(/\S/)
  await expect(page.locator('vite-error-overlay, #webpack-dev-server-client-overlay')).toHaveCount(0)
}

function collectErrors(page: Page) {
  const issues: string[] = []
  page.on('pageerror', err => issues.push(err.name))
  page.on('console', msg => {
    if (['error', 'warning'].includes(msg.type())) issues.push(msg.type() + ' ' + msg.location().url.split('?')[0])
  })
  page.on('response', response => {
    if (response.status() >= 400) issues.push(new URL(response.url()).pathname)
  })
  return issues
}

for (const panel of ['admin', 'user'] as const) {
  for (const ui of ['preview', 'legacy'] as const) {
    test('P11.1 ships dormant preferences before ' + panel + ' ' + ui, async ({ page }) => {
      const issues = collectErrors(page)
      await open(page, panel, ui)
      const result = await page.evaluate(() => {
        const scripts = Array.from(document.scripts, script => script.src)
        const position = scripts.findIndex(src => src.includes('/assets/panel-preferences.js'))
        return {
          early: position !== -1 && !scripts.slice(0, position).some(src => /umi\.js|admin\/i18n\.js/.test(src)),
          language: window.panelPreferences?.language(),
          display: window.panelPreferences?.display(),
          keys: Object.keys(localStorage).filter(key => key.endsWith('.language.v1')),
        }
      })
      expect(result).toEqual({ early: true, language: null, display: null, keys: [] })
      expect(issues).toEqual([])
    })
  }

  test('P11.1 ' + panel + ' preview starts in English even when storage is blocked', async ({ page }) => {
    await optIn(page)
    const issues = collectErrors(page)
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Denied', 'SecurityError') } })
    })
    await open(page, panel, 'preview')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-US')
    expect(await page.evaluate(() => window.panelPreferences?.chooseLanguage('fa-IR'))).toBe(false)
    expect(issues).toEqual([])
  })
}

for (const ui of ['legacy', 'preview'] as const) {
  test('P11.1 previous ' + ui + ' bootstrap accepts guest responses with or without preferences', async ({ page }) => {
    const issues = collectErrors(page)
    await page.route(u => u.origin === origin && u.pathname === '/', async route => {
      const response = await route.fetch({ maxRedirects: 0 })
      const body = (await response.text()).replace(/preferences: \{[^\n]+\},/, '')
        .replace(/<script src="\/assets\/panel-preferences\.js[^>]*><\/script>/, '')
      await route.fulfill({ response, body })
    })
    const config = '/api/v1/guest/comm/config'
    let oldResponse = false
    await page.route(u => u.origin === origin && u.pathname === config, async route => {
      const response = await route.fetch({ maxRedirects: 0 })
      const json = await response.json()
      expect(json.data.preferences.panel).toBe('user')
      if (oldResponse) delete json.data.preferences
      await route.fulfill({ response, json })
    })
    for (const old of [true, false]) {
      oldResponse = old
      const address = url('user', ui).replace('#/login', '#/register')
      const received = page.waitForResponse(r => new URL(r.url()).pathname === config)
      await page.goto(address)
      expect(Boolean((await (await received).json()).data.preferences)).toBe(!old)
      await expect(page.locator('input[type=password]').first()).toBeVisible()
      await expect(page).toHaveURL(address)
      expect(await page.evaluate(() => window.panelPreferences)).toBeUndefined()
      await page.goto('about:blank')
    }
    expect(issues).toEqual([])
  })
}

test('P11.1 fresh guest, explicit choices, RTL, reset and separate panels in one browser', async ({ page }) => {
  const issues = collectErrors(page)
  await optIn(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, 'user', 'preview')
  const html = page.locator('html')
  await expect(html).toHaveAttribute('lang', 'en-US')
  await expect(picker(page, 'user')).toHaveAccessibleName('Language')
  expect(await page.evaluate(() => [localStorage.getItem('umi_locale'), localStorage.getItem('v2board.user.language.v1'),
    document.cookie.includes('i18n=')])).toEqual([null, null, false])
  expect(await page.evaluate(() => window.panelPreferences?.language()?.names)).toEqual({
    'en-US': 'English', 'fa-IR': 'فارسی', 'zh-CN': '简体中文', 'ru-RU': 'Русский',
  })
  expect(await page.evaluate(() => window.panelPreferences?.display())).toEqual({
    timeZone: 'UTC', calendar: 'gregory', dateFormat: 'YMD', hourCycle: 'h23',
  })
  await picker(page, 'user').selectOption('fa-IR')
  await expect(html).toHaveAttribute('dir', 'rtl')
  await expect(picker(page, 'user')).toHaveAccessibleName('زبان')
  await expect(page.locator('input[type=password]')).toBeVisible()
  if (process.env.P11_CAPTURE) await page.screenshot({ path: process.env.P11_CAPTURE })
  await open(page, 'admin', 'legacy')
  await expect(html).toHaveAttribute('lang', 'en-US')
  await picker(page, 'admin').selectOption('zh-CN')
  await expect(html).toHaveAttribute('lang', 'zh-CN')
  await open(page, 'admin', 'preview')
  await expect(html).toHaveAttribute('lang', 'zh-CN')
  await open(page, 'user', 'preview')
  await expect(html).toHaveAttribute('lang', 'fa-IR')
  expect(await page.evaluate(() => window.panelPreferences?.chooseLanguage('auto'))).toBe(true)
  await page.reload()
  await expect(html).toHaveAttribute('lang', 'zh-CN')
  expect(await page.evaluate(() => window.panelPreferences?.chooseLanguage('site'))).toBe(true)
  await page.reload()
  await expect(html).toHaveAttribute('lang', 'en-US')
  expect(await page.evaluate(() => [
    localStorage.getItem('v2board.admin.language.v1'), localStorage.getItem('v2board.user.language.v1'),
    localStorage.getItem('umi_locale'), localStorage.getItem('v2board.admin.locale'), document.cookie.includes('i18n='),
  ])).toEqual(['zh-CN', 'site', null, null, false])
  expect(issues).toEqual([])
})

test('P11.1 upgrade reads existing cookie, then storage, and preserves clock and reset', async ({ page }) => {
  const issues = collectErrors(page)
  await optIn(page, true)
  await page.goto('/api/v1/health')
  await page.evaluate(() => {
    localStorage.setItem('umi_locale', 'fa-IR')
    localStorage.setItem('v2board.admin.locale', 'zh-CN')
  })
  await page.context().addCookies([{ url: origin, name: 'i18n', value: 'en-US' }])
  await open(page, 'user', 'preview')
  const html = page.locator('html')
  await expect(html).toHaveAttribute('lang', 'en-US')
  expect(await page.evaluate(() => window.panelPreferences?.display())).toBeNull()
  await page.context().addCookies([{ url: origin, name: 'i18n', value: 'invalid' }])
  await page.reload()
  await expect(html).toHaveAttribute('lang', 'fa-IR')
  expect(await page.evaluate(() => localStorage.getItem('v2board.user.language.v1'))).toBeNull()
  expect(await page.evaluate(() => window.panelPreferences?.chooseLanguage('site'))).toBe(true)
  await page.reload()
  await expect(html).toHaveAttribute('lang', 'en-US')
  expect(await page.evaluate(() => [document.cookie.includes('i18n=invalid'), localStorage.getItem('umi_locale')]))
    .toEqual([true, 'fa-IR'])
  await open(page, 'admin', 'preview')
  await expect(html).toHaveAttribute('lang', 'zh-CN')
  expect(issues).toEqual([])
})
