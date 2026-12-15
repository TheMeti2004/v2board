import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

const origin = 'http://127.0.0.1:18080'
const preview = '/test-admin?ui=preview#/plan'
const legacy = '/test-admin?ui=legacy#/plan'
const link = (page: Page) => page.getByTestId('exit-preview')
const rows = (page: Page) => page.locator('.ant-table-scroll .ant-table-body tbody tr')

async function state(request: APIRequestContext) {
  const data = await (await request.get('/__e2e', { maxRedirects: 0 })).json()
  if (!process.env.E2E_RUN || data.run !== process.env.E2E_RUN) throw Error('Wrong test stack')
  return data
}

async function signIn(request: APIRequestContext, page: Page) {
  await state(request)
  const response = await request.post('/api/v1/passport/auth/login', {
    maxRedirects: 0, form: { email: 'sample0@example.test', password: process.env.E2E_PASSWORD! },
  })
  expect(response.status()).toBe(200)
  const { data } = await response.json()
  expect(typeof data.auth_data).toBe('string')
  await page.context().addInitScript(token => {
    if (location.origin === 'http://127.0.0.1:18080' && !localStorage.getItem('authorization')) {
      localStorage.setItem('authorization', token)
    }
  }, data.auth_data)
  return data.auth_data as string
}

test.beforeEach(async ({ page }) => {
  await page.context().route('**/*', route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
  await page.clock.setFixedTime(new Date('2026-12-15T12:00:00Z'))
})

test('starts with the same independent data and renders the real plan table', async ({ request, page }) => {
  const data = await state(request)
  expect(data.plans).toEqual(['Demo Basic', 'Demo Premium', 'Demo Ultimate'])
  expect(data.users).toHaveLength(8)
  expect(data.users[1].transfer_enable).toBe(123)
  await signIn(request, page)
  const requests: string[] = []
  page.on('request', r => requests.push(r.url()))
  page.on('pageerror', e => console.error(e.message))
  await page.goto(preview)
  await expect(link(page)).toBeVisible()
  await expect(rows(page)).toHaveCount(3)
  await expect(page.locator('.ant-table-scroll th')).toHaveCount(17)
  await expect(rows(page).first()).toContainText('Demo Basic')
  await expect(rows(page).first()).toContainText('5.00')
  await expect(rows(page).first()).toContainText('Local Demo')
  expect(requests.some(r => r.includes('umi.js'))).toBe(false)
  expect(requests.some(r => r.includes('/build/v2board/user/'))).toBe(false)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({path: 'test-results/en-1440.png', animations:'disabled'})
})

test('legacy remains available, drawer clears state on close, cancel and uncheck', async ({ request, page }) => {
  await signIn(request, page)
  const initial = await state(request)
  await page.goto(legacy)
  await expect(page.getByText('Demo Basic', { exact:true }).first()).toBeVisible()
  await expect(link(page)).toHaveCount(0)
  const form = page.locator('.ant-drawer-open')
  const box = form.locator('input[type=checkbox]')
  async function edit(i = 0) {
    await page.locator('.ant-table-tbody .ant-dropdown-trigger:visible').nth(i).click()
    await page.locator('.ant-dropdown:visible .ant-dropdown-menu-item').first().click()
    await expect(form).toBeVisible()
    await expect(box).not.toBeChecked()
  }
  async function toggle() {
    await form.locator('.ant-checkbox-wrapper').click()
  }
  for (const close of ['.ant-drawer-close', '.v2board-drawer-action button:not(.ant-btn-primary)']) {
    await edit()
    await toggle()
    await expect(box).toBeChecked()
    await form.locator(close).click()
    await expect(form).toHaveCount(0)
  }
  await edit(1)
  await form.locator('.ant-drawer-close').click()
  await expect(form).toHaveCount(0)
  await edit()
  await toggle()
  await toggle()
  await expect(box).not.toBeChecked()
  const posted = page.waitForRequest(r => r.url().endsWith('/plan/save'))
  const saved = page.waitForResponse(r => r.url().endsWith('/plan/save'))
  await form.locator('.v2board-drawer-action .ant-btn-primary').click()
  expect((await posted).postDataJSON()).not.toHaveProperty('force_update')
  expect((await saved).status()).toBe(200)
  await expect(form).toHaveCount(0)
  expect((await state(request)).users).toEqual(initial.users)
})

test('locale, mobile drawer, keyboard and scroll stay scoped to the table', async ({ request, page }) => {
  await signIn(request, page)
  await page.goto(preview)
  for (const [locale, width, height] of [['fa-IR', 390, 844], ['zh-CN', 768, 1024], ['fa-IR', 1440, 900]] as const) {
    await page.setViewportSize({ width, height })
    const response = page.waitForRequest(r => r.url().endsWith('/test-admin/plan/fetch'))
    await page.locator('.admin-language select').selectOption(locale)
    expect((await response).headers()['content-language']).toBe(locale === 'zh-CN' ? 'zh-CN' : 'en-US')
    await expect(page.locator('html')).toHaveAttribute('lang', locale)
    await expect(page.locator('html')).toHaveAttribute('dir', locale === 'fa-IR' ? 'rtl' : 'ltr')
    await expect(rows(page)).toHaveCount(3)
    await page.evaluate(() => document.fonts.ready)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    const table = page.locator('.ant-table-scroll .ant-table-body')
    await expect(table).toHaveCSS('overflow-x', 'auto')
    await expect(rows(page).first().locator('td').nth(3)).toHaveCSS('font-weight', '600')
    await expect(rows(page).first().locator('td').nth(3)).toHaveCSS('padding', '16px 9px')
    const action = rows(page).first().locator('td').last()
    await expect(action).toBeInViewport()
    await page.screenshot({path: 'test-results/' + locale + '-' + width + '.png', animations:'disabled'})
    if (width === 390) {
      const menu = page.locator('button[aria-controls="sidebar"]')
      await menu.click()
      await expect(page.locator('#sidebar')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(menu).toBeFocused()
      await expect(page.locator('#sidebar')).toBeHidden()
    }
  }
})

test('hash navigation, back, refresh, explicit exit and independent customer entry', async ({ request, page }) => {
  await signIn(request, page)
  const target = preview + '?from=sample'
  await page.goto(target)
  await expect(rows(page)).toHaveCount(3)
  await page.reload()
  await expect(link(page)).toBeVisible()
  await page.locator('#sidebar a[href="#/order"]').click()
  await expect(page).toHaveURL(/#\/order$/)
  await expect(page.locator('script[src*="/admin/umi.js"]')).toHaveCount(1)
  await expect(link(page)).toHaveCount(0)
  await page.goBack()
  await expect(page).toHaveURL(origin + target)
  await expect(rows(page)).toHaveCount(3)
  await link(page).click()
  await expect(page).toHaveURL(origin + legacy + '?from=sample')
  await expect(page.getByText('Demo Basic', { exact: true }).first()).toBeVisible()
  await expect(link(page)).toHaveCount(0)
  await page.goto('/?ui=preview#/plan')
  await expect(page.locator('script[src*="/theme/default/assets/umi.js"]')).toHaveCount(1)
  await expect(page.locator('script[src*="/build/v2board/"]')).toHaveCount(0)
  await expect(link(page)).toHaveCount(0)
})

test('guest returns to login and a missing bundle falls back once without writes', async ({ request, page }) => {
  await page.goto(preview)
  await expect(page).toHaveURL(/#\/login$/)
  await signIn(request, page)
  const writes: string[] = []
  page.on('request', r => { if (r.method() !== 'GET') writes.push(r.url()) })
  let attempts = 0
  await page.route('**/build/v2board/admin/*.js', route => {
    attempts++
    return route.abort()
  })
  await page.goto(preview)
  await expect(page).toHaveURL(origin + legacy)
  await expect(page.getByText('Demo Basic', { exact:true }).first()).toBeVisible()
  expect(attempts).toBe(1)
  expect(writes).toEqual([])
})

test('form values affect subscribers only after explicit opt-in', async ({ request, page }) => {
  const token = await signIn(request, page)
  const initial = await state(request)
  async function save(fields: Record<string,string>) {
    return request.post('/api/v1/test-admin/plan/save', {
      headers: { authorization: token, accept: 'application/json' },
      maxRedirects: 0,
      form: { name: 'Demo Basic', id: 1, group_id: 2, transfer_enable: 30,
        speed_limit: 40, device_limit: 3, ...fields },
    })
  }
  for (const flag of [{}, {force_update:'false'}, {force_update:'0'}] as Record<string,string>[]) {
    expect((await save(flag)).status()).toBe(200)
    expect((await state(request)).users).toEqual(initial.users)
  }
  expect((await save({force_update:'invalid'})).status()).toBe(422)
  expect((await state(request)).users).toEqual(initial.users)
  await page.goto(legacy)
  await page.locator('.ant-table-tbody .ant-dropdown-trigger:visible').first().click()
  await page.locator('.ant-dropdown:visible .ant-dropdown-menu-item').first().click()
  const form = page.locator('.ant-drawer-open')
  await form.locator('.ant-checkbox-wrapper').click()
  const saved = page.waitForResponse(r => r.url().endsWith('/plan/save'))
  await form.locator('.v2board-drawer-action .ant-btn-primary').click()
  const response = await saved
  expect(response.request().postDataJSON().force_update).toBe('1')
  expect(response.status()).toBe(200)
  const after = await state(request)
  expect(after.users).toEqual(initial.users.map((user: {plan_id: number | null}) =>
    user.plan_id === 1 ? {...user, group_id: 2, transfer_enable: 30 * 2 ** 30, device_limit: 3, speed_limit: 40} : user))
})

test('loading, empty and failed lists are distinct and retry uses a single fresh GET', async ({ request, page }) => {
  await signIn(request, page)
  let release!: () => void
  const pause = new Promise<void>(resolve => { release = resolve })
  let calls = 0
  await page.route('**/test-admin/plan/fetch', async route => {
    calls++
    if (calls === 1) {
      await pause
      await route.fulfill({ json: { data: [] } })
    } else if (calls === 2) {
      await route.fulfill({ status: 500, json: { message: 'Test failure' } })
    } else {
      await route.continue()
    }
  })
  await page.goto(preview)
  await expect(page.getByRole('status')).toContainText('Loading')
  release()
  await expect(page.getByRole('status')).toHaveText('No data')
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Request failed')
  await page.getByText('Try again').click()
  await expect(rows(page)).toHaveCount(3)
  expect(calls).toBe(3)
})
