import { expect, test, type Page } from '@playwright/test'
import { customer } from './customer'
import { isolate, origin, state } from './session'

const languages = { 'en-US': 'English', 'fa-IR': 'فارسی', 'zh-CN': '简体中文', 'ru-RU': 'Русский' }
type Locale = keyof typeof languages
type Panel = 'admin' | 'user'
type UI = 'legacy' | 'preview'
const url = (panel: Panel, ui: UI, path = 'login') =>
  origin + (panel === 'admin' ? '/test-admin' : '/') + '?ui=' + ui + '#/' + path
const submit = 'button.font-w400, [data-testid=login-submit]'

test.use({ locale: 'zh-CN', reducedMotion: 'reduce', extraHTTPHeaders: { 'X-E2E-Panel-Language': 'enabled' } })
test.beforeEach(async ({ page, request }) => {
  await state(request)
  await isolate({ page })
})

function monitor(page: Page) {
  const issues: string[] = []
  page.on('pageerror', e => issues.push(e.message))
  page.on('console', m => {
    if (['error', 'warning'].includes(m.type())) issues.push(m.text().slice(0, 130))
  })
  page.on('response', r => {
    if (r.status() >= 400) issues.push(r.status() + ' ' + new URL(r.url()).pathname)
  })
  return async (address: string) => {
    await expect(page).toHaveURL(address)
    await expect(page).toHaveTitle(/\S/)
    await expect(page.locator('vite-error-overlay, #webpack-dev-server-client-overlay')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    expect(issues).toEqual([])
  }
}

async function change(page: Page, panel: Panel, ui: UI, code: Locale) {
  // Changing languages navigates. Let the previous page finish loading its icon fonts first.
  await page.evaluate(() => document.fonts.ready)
  if (panel === 'user' && ui === 'legacy') {
    await page.locator('.v2board-login-i18n-btn').click()
    const menu = page.locator('.ant-dropdown-menu-item')
    await expect(menu).toHaveCount(4)
    expect((await menu.allTextContents()).map(s => s.trim()).sort()).toEqual(Object.values(languages).sort())
    await menu.filter({ hasText: languages[code] }).click()
  } else {
    const picker = panel === 'admin' ? page.locator('.admin-language select') : page.getByTestId('user-language')
    await expect(picker.locator('option')).toHaveText(Object.values(languages))
    await picker.selectOption(code)
  }
  await expect(page.locator('html')).toHaveAttribute('lang', code)
  await expect(page.locator('html')).toHaveAttribute('dir', code === 'fa-IR' ? 'rtl' : 'ltr')
  await expect(page.locator('input[type=password]')).toBeVisible()
  const action = { 'en-US': panel === 'admin' ? 'Sign in' : 'Login', 'fa-IR': 'ورود', 'zh-CN': '登入', 'ru-RU': 'Войти' }
  await expect(page.locator(submit).first()).toHaveText(action[code])
}

for (const panel of ['admin', 'user'] as const) {
  for (const ui of ['preview', 'legacy'] as const) {
    test('P11.3 four languages on ' + panel + ' ' + ui, async ({ page }) => {
      const finish = monitor(page)
      await page.setViewportSize({ width: 390, height: 844 })
      const address = url(panel, ui)
      expect((await page.goto(address))?.status()).toBe(200)
      await expect(page.locator('input[type=password]')).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('lang', 'en-US')
      for (const code of ['fa-IR', 'zh-CN', 'en-US', 'ru-RU'] as const) {
        await change(page, panel, ui, code)
        await finish(address)
      }
      await page.evaluate(() => document.fonts.ready)
      await page.reload()
      await expect(page.locator('html')).toHaveAttribute('lang', 'ru-RU')
      await expect(page.locator(submit).first()).toHaveText('Войти')
      if (panel === 'user') await expect(page.locator('input[type=password]')).toHaveAccessibleName('Пароль')
      expect(await page.evaluate(panel => localStorage.getItem('v2board.' + panel + '.language.v1'), panel)).toBe('ru-RU')
      if (process.env.P113_CAPTURE) await page.screenshot({path: process.env.P113_CAPTURE + '/' + panel + '-' + ui + '.png'})
      await finish(address)

      if (panel === 'user' && ui === 'legacy') {
        const scripts = await page.locator('script[src*="/assets/i18n/"]').evaluateAll(nodes =>
          nodes.map(node => new URL((node as HTMLScriptElement).src).pathname.split('/').pop()))
        expect(scripts.sort()).toEqual(Object.keys(languages).map(code => code + '.js').sort())
      }
    })

    test('P11.3 Russian dashboard ' + panel + ' ' + ui, async ({ page }) => {
      await page.addInitScript(panel => localStorage.setItem('v2board.' + panel + '.language.v1', 'ru-RU'), panel)
      const finish = monitor(page)
      const address = url(panel, ui, 'dashboard')
      expect((await page.goto(url(panel, ui)))?.status()).toBe(200)
      await page.locator('input[type=text]').first().fill('sample' + (panel === 'admin' ? 0 : 1) + '@example.test')
      await page.locator('input[type=password]').fill(process.env.E2E_PASSWORD!)
      const submitted = page.waitForResponse(origin + '/api/v1/passport/auth/login')
      await page.locator(submit).first().click()
      const response = await submitted
      expect(response.request().headers()['content-language']).toBe('ru-RU')
      expect(response.request().headers()['x-v2board-panel']).toBe(panel)
      expect(response.headers()['content-language']).toBe('ru-RU')
      expect(response.status()).toBe(200)
      await expect(page.locator('body')).toContainText(panel === 'admin' ? 'Сейчас онлайн' : 'Моя подписка')
      if (process.env.P113_CAPTURE) {
        await page.screenshot({path: process.env.P113_CAPTURE + '/' + panel + '-' + ui + '-dashboard.png'})
      }
      await finish(address)
      await page.locator('#page-header .fa-user-circle, [data-testid=' + panel + '-account]').first().click()
      await page.getByText('Выйти', {exact: true}).first().click()
      await expect(page.locator(submit).first()).toHaveText('Войти')
      await expect(page.locator('html')).toHaveAttribute('lang', 'ru-RU')
      expect(await page.evaluate(() => localStorage.getItem('authorization') === null)).toBe(true)
    })
  }
  test('P11.3 fallback keeps Russian on ' + panel, async ({page}) => {
    await page.addInitScript(panel => localStorage.setItem('v2board.' + panel + '.language.v1', 'ru-RU'), panel)
    await page.route('**/build/v2board/' + panel + '/main-*.js', route => route.abort())
    await page.goto(url(panel, 'preview'))
    await expect(page).toHaveURL(url(panel, 'legacy'))
    await expect(page.locator(submit).first()).toHaveText('Войти')
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru-RU')
    await expect(page.locator('script[src*="/umi.js"]')).toHaveCount(1)
  })
}

async function russian(page: Page, panel: Panel) {
  await page.addInitScript(panel => localStorage.setItem('v2board.' + panel + '.language.v1', 'ru-RU'), panel)
  await page.setViewportSize({ width: 390, height: 844 })
}

async function layout(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru-RU')
  if (process.env.P113_CAPTURE) {
    await page.screenshot({path: process.env.P113_CAPTURE + '/' + name + '.png', animations: 'disabled'})
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(1)
}

async function fitsOnOneLine(page: Page, selector: string) {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 })
    const element = page.locator(selector).first()
    await expect(element).toBeVisible()
    const fits = await element.evaluate(node => {
      const text = document.createRange()
      text.selectNodeContents(node)
      const box = text.getBoundingClientRect()
      const bounds = node.getBoundingClientRect()
      return box.left >= bounds.left - 1 && box.right <= bounds.right + 1 &&
        box.height <= parseFloat(getComputedStyle(node).lineHeight) + 1
    })
    expect(fits, selector + ' at ' + width).toBe(true)
  }
}

for (const ui of ['preview', 'legacy'] as const) {
  test('P11.3 Persian invoice isolates identifiers and amounts ' + ui, async ({page, request}) => {
    await customer(request, page, 2)
    await page.evaluate(() => localStorage.setItem('v2board.user.language.v1', 'fa-IR'))
    const finish = monitor(page)
    await page.setViewportSize({ width: 390, height: 844 })
    const address = url('user', ui, 'order/E2E-COMPLETE-001')
    await page.goto(address)
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    const number = page.getByText('E2E-COMPLETE-001', { exact: true })
    const amount = page.locator('.order-amount > span:last-child, [data-testid=order-amount] bdi')
    await expect(number).toHaveCSS('direction', 'ltr')
    await expect(amount).toHaveCSS('direction', 'ltr')
    await expect(amount).toContainText('10.00 CNY')
    if (process.env.P113_CAPTURE) {
      await page.screenshot({path: process.env.P113_CAPTURE + '/fa-' + ui + '.png', animations: 'disabled'})
    }
    await expect(page.locator('#sidebar')).not.toBeInViewport()
    await finish(address)
  })

  test('P11.3 user registration, recovery and purchases ' + ui, async ({page, request}) => {
    await russian(page, 'user')
    const finish = monitor(page)
    for (const route of ['register', 'forgetpassword']) {
      const address = url('user', ui, route)
      await page.goto(address)
      const passwords = page.locator('input[type=password]')
      await expect(passwords).toHaveCount(2)
      await expect(passwords.last()).toHaveAccessibleName(/Подтвердите/)
      if (route === 'forgetpassword') await fitsOnOneLine(page, '.v2board-auth-box .form-row button')
      await layout(page, ui + '-' + route)
      await finish(address)
    }
    await customer(request, page, 2)
    for (const [route, selector] of [
      ['plan', '.block-header.plan, [data-testid=user-plans]'],
      ['plan/2', '.v2board-select, [data-testid=plan-apply]'],
      ['profile', 'input[type=password]'],
      ['order/E2E-COMPLETE-001', '.v2board-order-info, [data-testid=user-order-detail]'],
      ['ticket', 'tbody td, [data-testid=user-tickets]'],
    ] as const) {
      const address = url('user', ui, route)
      await page.goto(address)
      await expect(page.locator(selector).first()).toBeVisible()
      await expect(page.locator('#main-container')).toContainText(/[а-яё]/i)
      if (route === 'ticket') await fitsOnOneLine(page, '.v2-ticket-list thead th:nth-child(3)')
      await layout(page, ui + '-' + route.split('/').join('-'))
      await finish(address)
    }
  })

  test('P11.3 empty articles in the selected language ' + ui, async ({page, request}) => {
    await russian(page, 'user')
    await customer(request, page)
    const finish = monitor(page)
    const address = url('user', ui, 'knowledge')
    const fetch = page.waitForRequest('**/user/knowledge/fetch?*')
    await page.goto(address)
    const requestUrl = new URL((await fetch).url())
    expect(requestUrl.searchParams.get('language')).toBe('ru-RU')
    await expect(page.getByPlaceholder('Поиск по статьям')).toBeVisible()
    await expect(page.getByText('На этом языке пока нет статей.')).toBeVisible()
    await page.getByPlaceholder('Поиск по статьям').fill('nothing')
    await expect(page.getByText('Статьи не найдены.')).toBeVisible()
    await finish(address)
  })

  test('P11.3 preserve the language of an older article ' + ui, async ({page, request}) => {
    await customer(request, page, 0)
    const article = { id: 11, title: 'Original guide', body: 'Original body', language: 'zh-TW',
      updated_at: 1700000000, category: 'Docs', show: 1, sort: 1 }
    await page.route('**/test-admin/knowledge/fetch*', route => {
      const byId = new URL(route.request().url()).searchParams.get('id')
      return route.fulfill({ json: { data: byId ? article : [article] } })
    })
    await page.route('**/test-admin/knowledge/save', route => route.fulfill({json: {data: true}}))
    const address = url('admin', ui, 'knowledge')
    await page.goto(address)
    if (ui === 'preview') {
      await page.getByTestId('knowledge-edit').click()
      await expect(page.getByTestId('knowledge-language')).toHaveValue('zh-TW')
    } else {
      await page.locator('tbody a:visible').filter({ hasText: /^Edit$/ }).first().click()
      await expect(page.locator('.ant-drawer-open .ant-select-selection')).toContainText('zh-TW')
    }
    const saved = page.waitForRequest('**/test-admin/knowledge/save')
    if (ui === 'preview') await page.getByTestId('knowledge-save').click()
    else await page.locator('.ant-drawer-open button.ant-btn-primary').click()
    // The form-encoded Legacy client serializes IDs as strings. Preview uses JSON.
    expect((await saved).postDataJSON()).toMatchObject({
      id: ui === 'legacy' ? String(article.id) : article.id,
      title: article.title, body: article.body, language: article.language,
    })
  })

  test('P11.3 admin article picker ' + ui, async ({page, request}) => {
    await russian(page, 'admin')
    await customer(request, page, 0)
    const finish = monitor(page)
    const address = url('admin', ui, 'knowledge')
    await page.goto(address)
    if (ui === 'preview') {
      await page.getByTestId('knowledge-add').click()
      const picker = page.getByTestId('knowledge-language')
      await expect(picker.locator('option:not([value=""])')).toHaveText(Object.values(languages))
      await picker.selectOption('ru-RU')
    } else {
      await page.getByText('Добавить', {exact: true}).first().click()
      await page.locator('.ant-drawer-open .ant-select').last().click()
      const choices = page.locator('.ant-select-dropdown:visible .ant-select-dropdown-menu-item')
      await expect(choices).toHaveCount(4)
      expect((await choices.allTextContents()).sort()).toEqual(Object.values(languages).sort())
      await choices.filter({hasText: 'Русский'}).click()
    }
    await layout(page, ui + '-article')
    await finish(address)
  })

  test('P11.3 admin settings, orders and user editor ' + ui, async ({page, request}) => {
    await russian(page, 'admin')
    await customer(request, page, 0)
    const finish = monitor(page)
    for (const route of ['config/system', 'order', 'user']) {
      const address = url('admin', ui, route)
      await page.goto(address)
      if (route === 'config/system') await expect(page.locator('#main-container input').first()).toBeVisible()
      else await expect(page.locator('tbody td').first()).toBeVisible()
      if (route === 'user') {
        if (ui === 'legacy') {
          await page.locator('.ant-table-tbody .ant-dropdown-trigger:visible').first().click()
          await page.locator('.ant-dropdown:visible .ant-dropdown-menu-item').filter({ hasText: 'Изменить' }).first().click()
          await expect(page.locator('.ant-drawer-open .ant-calendar-picker-input')).toBeVisible()
          await page.locator('.ant-drawer-open .ant-calendar-picker-input').click()
          await expect(page.locator('.ant-calendar-column-header').first()).toHaveText(/^[а-яё]{2}$/i)
          await page.keyboard.press('Escape')
        } else {
          await page.getByTestId('user-row-actions').first().click()
          await page.getByTestId('user-edit').click()
          await expect(page.locator('#user-expired_at')).toBeVisible()
        }
      }
      await layout(page, ui + '-admin-' + route.split('/').join('-'))
      await finish(address)
    }
  })
}
