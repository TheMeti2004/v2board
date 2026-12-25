import { expect, test, type Page } from '@playwright/test'
import { hitTarget, textContrast } from './accessibility'
import { customer } from './customer'
import { isolate, origin } from './session'

test.use({
  locale: 'fa-IR', reducedMotion: 'reduce', hasTouch: true,
  viewport: { width: 320, height: 700 },
  extraHTTPHeaders: {
    'X-E2E-Panel-Language': 'enabled', 'X-E2E-Panel-Time': 'enabled', 'X-E2E-Panel-Account': 'enabled',
  },
})
test.beforeEach(isolate)

function watch(page: Page) {
  const issues: string[] = []
  page.on('pageerror', e => issues.push(e.name))
  page.on('console', m => {
    if (['error', 'warning'].includes(m.type())) issues.push(m.text().slice(0, 100))
  })
  page.on('response', r => {
    if (r.status() >= 400) issues.push(r.status() + ' ' + new URL(r.url()).pathname)
  })
  return () => expect(issues).toEqual([])
}

async function visit(page: Page, url: string) {
  await page.goto('about:blank')
  expect((await page.goto(url))?.status()).toBe(200)
  await expect(page).toHaveURL(origin + url)
  await expect(page).toHaveTitle('P12 Site')
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru-RU')
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  const heading = page.locator('#page-header').getByRole('heading', { level: 1 })
  await expect(heading).toHaveAccessibleName(/\S/)
  await expect(heading).toBeInViewport({ ratio: 1 })
  await expect(page.locator('vite-error-overlay, #webpack-dev-server-client-overlay')).toHaveCount(0)
  await page.evaluate(() => document.fonts.ready)
  expect(await heading.evaluate(h => h.scrollWidth - h.clientWidth)).toBeLessThanOrEqual(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
}

async function capture(page: Page, name: string) {
  if (process.env.P126_CAPTURE) {
    await page.screenshot({path: process.env.P126_CAPTURE + '/' + name + '.png', animations: 'disabled'})
  }
}

const tables = [
  ['server/manage', 'Видимость · P12 node'],
  ['plan', 'В продаже · Demo Basic'],
  ['notice', 'Видимость · P12 notice'],
  ['knowledge', 'Видимость · P12 article'],
  ['config/payment', 'Включено · P12 offline'],
  ['coupon', 'Включено · P12 coupon'],
] as const

if (process.env.P12_ADMIN === 'full') for (const ui of ['legacy', 'preview']) {
  test('P12.6 named admin switches and search ' + ui, async ({ page, request, browserName }) => {
    test.setTimeout(90_000)
    await customer(request, page, 0)
    await page.evaluate(() => localStorage.setItem('v2board.admin.language.v1', 'ru-RU'))
    const clean = watch(page)
    const base = '/test-admin?ui=' + ui + '#/'
    const main = page.locator('#main-container')
    for (const [path, name] of tables) {
      await visit(page, base + path)
      const control = main.getByRole('switch', { name, exact: true })
      await expect(control).toBeVisible()
      await expect(control).toHaveAttribute('aria-checked', /^(true|false)$/)
      if (path === 'plan') await expect(main.getByRole('switch', { name: 'Продление · Demo Basic' })).toBeVisible()
      if (path === 'server/manage') {
        const input = main.locator('input.ant-input')
        await expect(input).toHaveAccessibleName('Поиск по ключевому слову')
        expect(await textContrast(input)).toBeGreaterThanOrEqual(4.5)
        await expect(main.getByRole('button', { name: 'Новый узел' })).toBeVisible()
        const toolbar = await input.locator('..').boundingBox()
        const target = await control.boundingBox()
        expect(target!.y).toBeGreaterThanOrEqual(toolbar!.y + toolbar!.height)
        await hitTarget(control)
        await capture(page, [browserName, ui, 'nodes', 320].join('-'))
        await input.tap()
        await expect(input).toBeFocused()
        await input.fill('absent-node')
        await expect(control).toHaveCount(0)
        await input.clear()
        await expect(control).toBeVisible()
        await page.setViewportSize({width: 1440, height: 900})
        await capture(page, [browserName, ui, 'nodes', 1440].join('-'))
      }
      await control.focus()
      await expect(control).toBeFocused()
      await hitTarget(control)
      await page.evaluate(() => document.fonts.ready)
      clean()
    }
    await visit(page, base + 'config/system')
    await expect(main.locator('input.form-control').first()).toHaveAccessibleName('Название сайта')
    await expect(main.getByRole('switch').first()).toHaveAccessibleName(/\S/)
    await visit(page, base + 'ticket')
    await expect(main.locator('input.ant-input').first()).toHaveAccessibleName('Поиск по эл. почте')
    await visit(page, base + 'user')
    await expect(main.getByRole('button', { name: 'Создать пользователя', exact: true }).first()).toBeVisible()
    clean()
  })

  test('P12.6 customer knowledge search by touch and keyboard ' + ui, async ({ page, request, browserName }) => {
    await customer(request, page, 2)
    await page.evaluate(() => localStorage.setItem('v2board.user.language.v1', 'ru-RU'))
    const clean = watch(page)
    await visit(page, '/?ui=' + ui + '#/knowledge')
    const form = page.getByRole('search')
    const input = form.locator('input')
    const submit = form.getByRole('button', { name: 'Поиск по статьям' })
    await expect(input).toHaveAccessibleName('Поиск по статьям')
    expect(await textContrast(input)).toBeGreaterThanOrEqual(4.5)
    await hitTarget(submit)
    await input.tap()
    await expect(input).toBeFocused()
    await input.fill('P12')
    await page.keyboard.press('Tab')
    await expect(submit).toBeFocused()
    await expect(submit).toHaveCSS('outline-style', 'solid')
    await capture(page, [browserName, ui, 'search', 320].join('-'))
    await submit.press('Enter')
    await expect(input).toHaveValue('P12')
    await expect(page.getByText('Статьи не найдены.', { exact: true })).toBeVisible()
    clean()
  })
}

if (process.env.P12_ADMIN === 'full') for (const agent of ['Android Mobile', 'iPhone Mobile']) {
  test.describe('Mobile list ' + agent, () => {
    test.use({ userAgent: agent })
    test('P12.6 original node list exposes its switch ' + agent, async ({ page, request, browserName }) => {
      await customer(request, page, 0)
      await page.evaluate(() => localStorage.setItem('v2board.admin.language.v1', 'ru-RU'))
      const clean = watch(page)
      await visit(page, '/test-admin?ui=legacy#/server/manage')
      const card = page.locator('.v2board_node_mobile')
      const control = card.getByRole('switch', { name: 'Видимость · P12 node' })
      await hitTarget(control)
      const input = page.locator('#main-container input.ant-input')
      await input.tap()
      await expect(input).toBeFocused()
      await capture(page, [browserName, agent.split(' ')[0], 'nodes', 320].join('-'))
      clean()
    })
  })
}

const reviews = [
  ['en-US', 'Passwords do not match', 'Ban the selected users?'],
  ['fa-IR', 'رمزهای عبور یکسان نیستند', 'کاربران انتخاب‌شده مسدود شوند؟'],
  ['zh-CN', '两次密码输入不同', '确定要进行封禁吗？'],
  ['ru-RU', 'Пароли не совпадают', 'Заблокировать выбранных пользователей?'],
] as const

if (process.env.P12_ADMIN === 'full') for (const [locale, mismatch, question] of reviews) {
  test('P12.6 localized errors and filtered confirmation ' + locale, async ({ page, request, browserName }) => {
    const clean = watch(page)
    const writes: string[] = []
    await page.route('**/api/**', route => {
      const req = route.request()
      if (req.method() === 'GET' || req.url().endsWith('/user/previewScope')) return route.fallback()
      writes.push(new URL(req.url()).pathname)
      return route.abort()
    })
    await page.goto('/api/v1/health')
    await page.evaluate(code => {
      for (const panel of ['admin', 'user']) localStorage.setItem('v2board.' + panel + '.language.v1', code)
    }, locale)
    for (const ui of ['preview', 'legacy']) {
      const path = '/?ui=' + ui + '#/register'
      expect((await page.goto(path))?.status()).toBe(200)
      await expect(page).toHaveURL(origin + path)
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      const passwords = page.locator('input[type=password]')
      await page.locator('input[type=text]').first().fill('example@example.test')
      await passwords.first().fill('Sample#102')
      await passwords.last().fill('Sample#103')
      await passwords.last().press('Enter')
      await expect(page.locator('.password-error[role=alert]')).toHaveText(mismatch)
      await expect(passwords.last()).toHaveAccessibleDescription(mismatch)
      await expect(passwords.last()).toBeFocused()
      await page.evaluate(() => document.fonts.ready)
      clean()
    }

    await customer(request, page, 0)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/test-admin?ui=preview#/user')
    const actions = page.getByTestId('user-actions')
    await page.getByTestId('user-filters').click()
    await page.locator('#record-filters button.w-100').click()
    await page.locator('#filter-0-key').selectOption('email')
    await page.locator('#filter-0-condition').selectOption('模糊')
    await page.locator('#filter-0-value').fill('sample1@example.test')
    await page.locator('button[form="record-filters"]').click()
    await expect(page.locator('tbody tr')).toHaveCount(1)
    await actions.press('Enter')
    await page.getByTestId('user-ban').press('Enter')
    const dialog = page.getByTestId('confirm-dialog')
    await expect(dialog).toContainText(question)
    await expect(dialog).toContainText('sample1@example.test')
    await expect(dialog.locator('strong')).toContainText('· 1')
    await expect(page.getByTestId('confirm-accept')).toBeEnabled()
    await expect(page.getByTestId('confirm-cancel')).toBeFocused()
    await capture(page, [browserName, locale, 'cancel', 390].join('-'))
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(actions).toBeFocused()
    expect(writes).toEqual([])
    clean()
  })
}
