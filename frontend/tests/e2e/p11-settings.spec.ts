import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { isolate, login, origin, signIn } from './session'

const api = '/api/v1/test-admin/config/'
const fetchLanguages = api + 'fetch?key=panel_preferences'
const save = api + 'save'
const address = (ui: string) => origin + '/test-admin?ui=' + ui + '#/config/system'
const policies = ['admin', 'user'] as const
const codes = ['en-US', 'fa-IR', 'zh-CN', 'ru-RU']
type Policy = {default: string, enabled: string[]}
type Editor = {admin: Policy, user: Policy, version: string, operationalTimeZone: string}

test.use({ extraHTTPHeaders: { 'X-E2E-Panel-Language': 'enabled' }, reducedMotion: 'reduce' })
test.beforeEach(isolate)

async function read(request: APIRequestContext, token: string): Promise<Editor> {
  const response = await request.get(fetchLanguages, {headers: {Authorization: token}})
  expect(response.status()).toBe(200)
  const data = (await response.json()).data
  expect(Object.keys(data)).toEqual(['panel_preferences'])
  expect(Object.keys(data.panel_preferences).sort()).toEqual(['admin', 'operationalTimeZone', 'user', 'version'])
  return data.panel_preferences
}

async function restore(request: APIRequestContext, token: string, original: Editor) {
  const current = await read(request, token)
  if (current.version === original.version) return
  const result = await request.post(save, {
    headers: {Authorization: token},
    data: {panel_preferences: {version: current.version, admin: original.admin, user: original.user}},
  })
  expect(result.status()).toBe(200)
  expect(await read(request, token)).toEqual(original)
}

function monitor(page: Page) {
  const writes: unknown[] = []
  const issues: string[] = []
  let reads = 0
  page.on('request', r => {
    if (r.url() === origin + save) writes.push(r.postDataJSON())
    if (r.url() === origin + fetchLanguages) reads++
  })
  page.on('pageerror', e => issues.push(e.name))
  page.on('console', m => {
    if (['warning', 'error'].includes(m.type())) issues.push(m.type() + ' ' + m.location().url.split('?')[0])
  })
  page.on('response', r => {
    if (r.status() >= 400) issues.push(r.status() + ' ' + new URL(r.url()).pathname)
  })
  return { writes, issues, reads: () => reads }
}

async function open(page: Page, ui: string) {
  expect((await page.goto(address(ui)))?.status()).toBe(200)
  await expect(page).toHaveURL(address(ui))
  await expect(page).toHaveTitle(/\S/)
  await expect(page.locator('vite-error-overlay, #webpack-dev-server-client-overlay')).toHaveCount(0)
  await expect(page.getByTestId('languages-admin-default')).toBeVisible()
  await expect(page.getByTestId('languages')).toHaveCount(1)
  await expect(page.locator('script[src*="/umi.js"]')).toHaveCount(ui === 'legacy' ? 1 : 0)
}

async function capture(page: Page, name: string) {
  const section = page.getByTestId('languages')
  await page.evaluate(() => document.fonts.ready)
  await section.evaluate(element => element.scrollIntoView({block: 'center'}))
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  expect(await section.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
  if (process.env.P114_CAPTURE) {
    await section.screenshot({path: process.env.P114_CAPTURE + '/' + name + '.png', animations: 'disabled'})
  }
}

for (const ui of ['preview', 'legacy'] as const) {
  test('P11.4 preview, cancel, save once and read back in ' + ui, async ({page, request}) => {
    const token = await signIn(request, page)
    const before = await read(request, token)
    const events = monitor(page)
    await open(page, ui)
    const field = (name: string) => page.getByTestId('languages-' + name)
    const input = field('user-default')
    const submit = field('save')
    for (const panel of policies) {
      await expect(field(panel + '-en-US')).toBeDisabled()
      await expect(field(panel + '-en-US')).toBeChecked()
      await expect(field(panel + '-default')).toHaveValue('en-US')
    }
    await expect(field('zone')).toHaveText(before.operationalTimeZone)
    await expect(submit).toBeDisabled()
    await input.selectOption('fa-IR')
    await expect(field('user-preview')).toHaveText('وارد حساب خود شوید')
    await expect(field('user-preview')).toHaveAttribute('dir', 'rtl')
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
    await field('user-fa-IR').uncheck()
    await expect(input).toHaveValue('en-US')
    await expect(input.locator('option')).toHaveCount(3)
    await field('cancel').click()
    await expect(field('user-fa-IR')).toBeChecked()
    await expect(submit).toBeDisabled()
    expect(events.writes).toEqual([])
    await input.selectOption('fa-IR')
    await field('user-ru-RU').uncheck()
    await field('admin-default').selectOption('zh-CN')
    await capture(page, ui + '-desktop')
    await page.getByRole('tab').nth(1).click()
    await expect(input).toBeHidden()
    await page.getByRole('tab').first().click()
    await expect(input).toHaveValue('fa-IR')
    expect(events.writes).toEqual([])
    const site = ui === 'preview' ? page.getByTestId('system-app_name') : page.getByPlaceholder('Enter the site name')
    const title = await site.inputValue()
    if (ui === 'preview') await site.fill('Unrelated unsaved draft')
    try {
      const confirmed = page.waitForResponse(origin + fetchLanguages)
      const posted = page.waitForResponse(origin + save)
      await submit.click()
      expect((await posted).status()).toBe(200)
      expect((await confirmed).status()).toBe(200)
      await expect(page.locator('.language-actions [role=status]')).toContainText('Languages saved')
      await expect(submit).toBeDisabled()
      expect(events.reads()).toBe(2)
      expect(events.writes).toEqual([{panel_preferences: {version: before.version, admin: {default: 'zh-CN'},
        user: {default: 'fa-IR', enabled: ['en-US', 'fa-IR', 'zh-CN']}}}])
      if (ui === 'preview') {
        await expect(site).toHaveValue('Unrelated unsaved draft')
        await page.getByTestId('system-cancel').click()
      }
      await expect(site).toHaveValue(title)
      const latest = await read(request, token)
      expect(latest.operationalTimeZone).toBe(before.operationalTimeZone)
      expect(latest.admin.default).toBe('zh-CN')
      expect(latest.user.default).toBe('fa-IR')
      expect(latest.version).not.toBe(before.version)
      const guest = (await (await request.get('/api/v1/guest/comm/config')).json()).data.preferences
      expect(guest.default).toBe('fa-IR')
      expect(guest.enabled).not.toContain('ru-RU')
      await page.reload()
      await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
      await expect(input).toHaveValue('fa-IR')
      await expect(page.locator('#languages-title')).toHaveText('语言与时间')
      expect(events.issues).toEqual([])
      await page.goto('/?ui=' + ui + '#/dashboard')
      await expect(page.locator('html')).toHaveAttribute('lang', 'fa-IR')
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
      await expect(page.locator('#main-container')).toBeVisible()
    } finally {
      await restore(request, token, before)
    }
  })

  test('P11.4 narrow screens and independent drafts in ' + ui, async ({page, request}) => {
    await signIn(request, page)
    const events = monitor(page)
    await page.setViewportSize({width: 390, height: 844})
    await page.addInitScript(() => localStorage.setItem('v2board.admin.language.v1', 'fa-IR'))
    await open(page, ui)
    const selected = page.getByTestId('languages-admin-default')
    await expect(page.locator('#languages-title')).toHaveText('زبان و زمان')
    await expect(page.getByTestId('languages')).toHaveCSS('direction', 'rtl')
    await selected.selectOption('ru-RU')
    await expect(page.getByTestId('languages-admin-preview')).toHaveText('Войдите в свою учётную запись')
    await expect(page.getByTestId('languages-admin-preview')).toHaveAttribute('dir','ltr')
    await capture(page, ui + '-fa')
    await page.setViewportSize({width: 320, height: 920})
    await capture(page, ui + '-small')
    await page.getByTestId('languages-cancel').click()
    await expect(selected).toHaveValue('en-US')
    expect(events.writes).toEqual([])
    expect(events.issues).toEqual([])
  })
}

test('P11.4 rejects guest and non-admin writes and invalid final policies', async ({ request }) => {
  const admin = await login(request, 0)
  const before = await read(request, admin)
  const patch = {version: before.version, admin: {default: 'fa-IR'}}
  for (const token of ['', await login(request, 1)]) {
    const headers = {Authorization: token}
    expect((await request.get(fetchLanguages, {headers})).status()).toBe(403)
    expect((await request.post(save, {headers, data: {panel_preferences: patch}})).status()).toBe(403)
  }
  for (const value of [
    {...patch, admin: {enabled: ['fa-IR']}}, {...patch, user: {enabled: []}},
    {...patch, user: {default: 'invalid'}}, {...patch, admin: {default: 'ru-RU', enabled: ['en-US']}},
    {...patch, operationalTimeZone: 'UTC'}, {...patch, other: {enabled: codes}},
  ]) {
    expect((await request.post(save, {headers: {Authorization: admin}, data: {panel_preferences: value}})).status()).toBe(422)
  }
  expect(await read(request, admin)).toEqual(before)
})

test('P11.4 two admin forms keep the losing draft and never overwrite a newer policy', async ({page, request}) => {
  const token = await signIn(request, page)
  const before = await read(request, token)
  const other = await page.context().newPage()
  const events = monitor(page)
  try {
    await open(page, 'preview')
    await open(other, 'legacy')
    const user = page.getByTestId('languages-user-default')
    await user.selectOption('ru-RU')
    await other.getByTestId('languages-user-default').selectOption('zh-CN')
    await other.getByTestId('languages-save').click()
    await expect(other.locator('.language-actions [role=status]')).toContainText('Languages saved')
    const rejected = page.waitForResponse(origin + save)
    await page.getByTestId('languages-save').click()
    expect((await rejected).status()).toBe(409)
    await expect(page.locator('.language-actions [role=alert]')).toContainText('Another admin')
    await expect(user).toHaveValue('ru-RU')
    await expect(page.getByTestId('languages-save')).toBeDisabled()
    expect((await read(request, token)).user.default).toBe('zh-CN')
    page.once('dialog', dialog => dialog.dismiss())
    await page.getByTestId('languages-reload').click()
    await expect(user).toHaveValue('ru-RU')
    page.once('dialog', dialog => dialog.accept())
    await page.getByTestId('languages-reload').click()
    await expect(user).toHaveValue('zh-CN')
    expect(events.writes).toHaveLength(1)
    expect(events.reads()).toBe(2)
  } finally {
    await other.close()
    await restore(request, token, before)
  }
})

test('P11.4 a successful POST alone never confirms a save and is not replayed', async ({page, request}) => {
  await signIn(request, page)
  const events = monitor(page)
  await page.route(origin + save, route => route.fulfill({ json: {data: true} }))
  await open(page, 'legacy')
  const field = page.getByTestId('languages-user-default')
  await field.selectOption('fa-IR')
  const button = page.getByTestId('languages-save')
  await button.evaluate((node: HTMLButtonElement) => { node.click(); node.click() })
  await expect(page.locator('.language-actions [role=alert]')).toContainText('Could not confirm')
  await expect(field).toHaveValue('fa-IR')
  await expect(button).toBeDisabled()
  await expect(page.getByTestId('languages-reload')).toBeVisible()
  expect(events.writes).toHaveLength(1)
  expect(events.reads()).toBe(2)
  expect(events.issues).toEqual([])
})

test('P11.4 the rollback switch hides the section and closes its admin API', async ({page, request}) => {
  const token = await signIn(request, page)
  await page.setExtraHTTPHeaders({'X-E2E-Panel-Language': 'disabled'})
  const headers = {Authorization: token, 'X-E2E-Panel-Language': 'disabled'}
  expect((await request.get(fetchLanguages, {headers})).status()).toBe(403)
  expect((await request.post(save, {headers, data: {panel_preferences: {}}})).status()).toBe(403)
  for (const ui of ['preview', 'legacy']) {
    await page.goto(address(ui))
    await expect(page.getByRole('tab').first()).toBeVisible()
    await expect(page.getByTestId('languages')).toHaveCount(0)
  }
})

test('P11.4 legacy site autosave leaves the language draft untouched', async ({page, request}) => {
  await signIn(request, page)
  const events = monitor(page)
  await page.route(origin + save, route => route.fulfill({ json: {data: true} }))
  await open(page, 'legacy')
  const field = page.getByTestId('languages-user-default')
  await field.selectOption('ru-RU')
  const posted = page.waitForResponse(origin + save)
  await page.getByPlaceholder('Enter the site name').fill('Test site')
  await posted
  await expect(field).toHaveValue('ru-RU')
  await expect(page.getByTestId('languages-save')).toBeEnabled()
  await page.getByTestId('languages-cancel').click()
  expect(events.writes).toHaveLength(1)
  expect(events.writes[0]).toMatchObject({app_name: 'Test site'})
  expect(events.writes[0]).not.toHaveProperty('panel_preferences')
  expect(events.issues).toEqual([])
})

test('P11.4 Russian labels stay accessible at mobile width', async ({page, request}) => {
  await signIn(request, page)
  await page.addInitScript(() => localStorage.setItem('v2board.admin.language.v1', 'ru-RU'))
  await page.setViewportSize({width: 320, height: 980})
  for (const ui of ['preview', 'legacy']) {
    await open(page, ui)
    await expect(page.locator('#languages-title')).toHaveText('Язык и время')
    const group = page.getByRole('group', {name: 'Панель пользователя', exact: true})
    await group.getByRole('checkbox', {name: 'Русский'}).press('Space')
    const select = group.getByRole('combobox', {name: 'Язык по умолчанию'})
    await expect(select.locator('option')).toHaveCount(3)
    const button = page.getByRole('button', {name: 'Сохранить языки'})
    await expect(button).toBeEnabled()
    await capture(page, ui + '-ru')
    await page.getByTestId('languages-cancel').click()
  }
})
