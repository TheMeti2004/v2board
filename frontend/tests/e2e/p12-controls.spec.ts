import { expect, test, type Page } from '@playwright/test'
import { api, btn, path, response, saved } from './admin'
import { isolate, login, origin, signIn, state } from './session'

const features = {
  'X-E2E-Panel-Language': 'enabled', 'X-E2E-Panel-Time': 'enabled', 'X-E2E-Panel-Account': 'enabled',
}
const old = (route: string) => '/test-admin?ui=legacy#/' + route
test.use({ reducedMotion: 'reduce', locale: 'en-US', timezoneId: 'UTC', extraHTTPHeaders: features })
test.beforeEach(isolate)

async function session(page: Page, token: string) {
  await page.goto('/api/v1/health')
  await page.evaluate(value => localStorage.setItem('authorization', value), token)
}

// The opt-in full profile has two distinct administrators.
if (process.env.P12_ADMIN === 'full') {
  for (const ui of ['legacy', 'preview']) test('P12.4 login, account, dark mode and logout ' + ui, async ({ request, page }) => {
    await state(request)
    const address = ui === 'legacy' ? old : path
    await page.goto(address('login'))
    await page.locator('input[type=text]').first().fill('sample0@example.test')
    await page.locator('input[type=password]').fill(process.env.E2E_PASSWORD!)
    await page.locator('button.font-w400, [data-testid=login-submit]').first().click()
    await expect(page).toHaveURL(origin + address('dashboard'))
    await expect(page.locator('.v2board-stats-bar').first()).toBeVisible()
    await page.locator('#page-header .fa-sun, [data-testid=admin-dark]').first().click()
    await expect(page.locator('html')).toHaveAttribute('data-darkreader-mode', 'dynamic')
    await expect.poll(async () => (await page.context().cookies(origin)).find(c => c.name === 'dark_mode')?.value).toBe('1')
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-darkreader-mode', 'dynamic')
    await expect(page.locator('.v2board-stats-bar').first()).toBeVisible()
    await page.locator('#page-header .fa-user-circle, [data-testid=admin-account]').first().click()
    await page.locator('.fa-sign-out-alt,[data-testid=admin-logout]').first().click()
    await expect(page.locator('input[type=password]')).toBeVisible()
    expect(await page.evaluate(() => localStorage.getItem('authorization') === null)).toBe(true)
    await page.goto(ui === 'legacy' ? path('plan') : old('plan'))
    await expect(page.locator('input[type=password]')).toBeVisible()
    await expect(page.locator('tbody td')).toHaveCount(0)
  })

  test('P12.4 independent admins retain the losing draft and reload the winning policy', async ({ request, page, browser }) => {
    const first = await signIn(request, page)
    const second = await login(request, 8)
    const read = async () => (await api(request, first, 'test-admin/config/fetch?key=panel_preferences')).panel_preferences
    const initial = await read()
    const other = await browser.newPage({ baseURL: origin, extraHTTPHeaders: features, serviceWorkers: 'block' })
    try {
      await isolate({ page: other })
      await session(other, second)
      await page.goto(path('config/system'))
      await other.goto(old('config/system'))
      const choice = btn(page, 'languages-user-default')
      await choice.selectOption('ru-RU')
      await btn(other, 'languages-user-default').selectOption('zh-CN')
      await saved(other, 'config/save', 'languages-save')
      await expect(other.locator('.language-actions [role=status]')).toContainText('Settings saved')
      const rejected = response(page, 'config/save')
      await btn(page, 'languages-save').click()
      expect((await rejected).status()).toBe(409)
      await expect(choice).toHaveValue('ru-RU')
      await expect(btn(page, 'languages-save')).toBeDisabled()
      expect((await read()).user.default).toBe('zh-CN')
      page.once('dialog', dialog => dialog.accept())
      await btn(page, 'languages-reload').click()
      await expect(choice).toHaveValue('zh-CN')
    } finally {
      await other.close()
      const current = await read()
      if (current.version !== initial.version) await api(request, first, 'test-admin/config/save', {
        panel_preferences: { version: current.version, user: initial.user, admin: initial.admin },
      })
      expect(await read()).toEqual(initial)
    }
  })

  test('P12.4 cancel, changed selection, single consent, role checks and admin rollback', async ({ page, request }) => {
    const admin = await signIn(request, page)
    const second = await login(request, 8)
    const user = await login(request, 1)
    const tag = 'p124.example.test'
    const filter = [{ key: 'email', condition: '模糊', value: tag }]
    const add = (email_prefix: string) => api(request, second, 'test-admin/user/generate', {
      email_prefix, email_suffix: tag, password: process.env.E2E_PASSWORD,
    })
    async function members() {
      const data: { id: number, banned: number, email: string }[] = await api(request, admin, 'test-admin/user/fetch?pageSize=100')
      return data.map(({ id, email, banned }) => ({ id, email, banned })).sort((a, b) => a.id - b.id)
    }
    const original = await members()
    await add('first')
    const before = await members()
    expect(before).toHaveLength(original.length + 1)
    const writes: string[] = []
    page.on('request', r => { if (r.url().includes('/user/bulk/')) writes.push(r.method()) })
    await page.goto(path('user'))
    await btn(page, 'user-filters').click()
    await page.locator('#record-filters button.w-100').click()
    await page.locator('#filter-0-key').selectOption('email')
    await page.locator('#filter-0-condition').selectOption('模糊')
    await page.locator('#filter-0-value').fill(tag)
    await page.locator('button[form="record-filters"]').click()
    async function preview(total: number) {
      await expect(page.locator('tbody tr')).toHaveCount(total)
      await btn(page, 'user-actions').click()
      const read = response(page, 'user/previewScope')
      await btn(page, 'user-ban').click()
      const result = await read
      expect(result.request().postDataJSON()).toEqual({ filter, action: 'ban' })
      const scope = (await result.json()).data
      expect(scope.total).toBe(total)
      await expect(btn(page, 'confirm-dialog')).toContainText(tag)
      await expect(btn(page, 'confirm-accept')).toBeEnabled()
      return { filter, ...scope }
    }
    await preview(1)
    await btn(page, 'confirm-cancel').click()
    expect(await members()).toEqual(before)
    expect(writes).toEqual([])
    await preview(1)
    await add('second')
    const changed = await members()
    const rejected = response(page, 'user/bulk/ban')
    await btn(page, 'confirm-accept').click()
    const conflict = await rejected
    expect(conflict.status()).toBe(409)
    expect(conflict.headers()['x-v2board-error']).toBe('admin_refresh_selection')
    await expect(btn(page, 'confirm-accept')).toBeDisabled()
    await expect(btn(page, 'confirm-dialog').getByRole('alert')).toContainText('changed')
    expect(await members()).toEqual(changed)
    await btn(page, 'confirm-cancel').click()
    const consent = await preview(2)
    await api(request, second, 'test-admin/user/bulk/ban', consent, 409)
    for (const entry of [old, path]) {
      const headers = { Authorization: user, Referer: origin + entry('user'), Accept: 'application/json' }
      for (const [endpoint, data] of [['previewScope', { filter, action: 'ban' }], ['bulk/ban', consent]] as const) {
        const denied = await request.post('/api/v1/test-admin/user/' + endpoint, { headers, data, maxRedirects: 0 })
        expect(denied.status()).toBe(403)
      }
    }
    expect(await members()).toEqual(changed)
    const applied = response(page, 'user/bulk/ban')
    await btn(page, 'confirm-accept').dblclick()
    expect((await applied).status()).toBe(200)
    await expect(btn(page, 'confirm-dialog')).toBeHidden()
    expect(writes).toEqual(['POST', 'POST'])
    await api(request, admin, 'test-admin/user/bulk/ban', consent, 409)
    const after = await members()
    expect(after.filter(u => u.email.endsWith(tag)).map(u => u.banned)).toEqual([1, 1])
    expect(after.filter(u => !u.email.endsWith(tag))).toEqual(original)
    await page.goto(path('plan'))
    await btn(page, 'exit-preview').click()
    await expect(page).toHaveURL(origin + old('plan'))
    await expect(page.locator('tbody').first()).toContainText('Demo Basic')
    await expect(page.locator('script[src*="/umi.js"]')).toHaveCount(1)
    await page.goto(path('plan'))
    await expect(btn(page, 'plan-add')).toBeEnabled()
    expect(await members()).toEqual(after)
  })

  for (const kind of ['coupon', 'giftcard']) test('P12.4 ' + kind + ' preserves cents and both timestamps after save', async ({ page, request }) => {
    const token = await signIn(request, page)
    const read = async () => (await api(request, token, 'test-admin/' + kind + '/fetch'))[0]
    const before = await read()
    const field = (name: string) => btn(page, kind + '-' + name)
    await page.goto(path(kind))
    await field('edit').click()
    await expect(field('dialog')).toContainText('€')
    const start = await field('started_at').inputValue()
    const end = await field('ended_at').inputValue()
    await field('value').fill('12.34')
    const data = await saved(page, kind + '/generate', kind + '-save')
    const expected = { id: before.id, value: 1234, started_at: before.started_at, ended_at: before.ended_at }
    expect(data).toMatchObject(expected)
    await expect(field('dialog')).toBeHidden()
    expect(await read()).toMatchObject(expected)
    await page.reload()
    await field('edit').click()
    await expect(field('value')).toHaveValue('12.34')
    await expect(field('started_at')).toHaveValue(start)
    await expect(field('ended_at')).toHaveValue(end)
    await expect(field('dialog')).toContainText('€')
  })

  test('P12.4 reload a pending assignment and its cancellation without changing its amount or date', async ({ page, request }) => {
    const token = await signIn(request, page)
    const orders = async () => api(request, token, 'test-admin/order/fetch')
    const before = await orders()
    await page.goto(path('order'))
    await btn(page, 'order-add').click()
    await page.locator('input[name=email]').fill('sample5@example.test')
    await page.locator('select[name=plan_id]').selectOption('2')
    await page.locator('select[name=period]').selectOption('month_price')
    await page.locator('input[name=total_amount]').fill('12.34')
    await expect(btn(page, 'confirm-dialog')).toContainText('€')
    expect(await saved(page, 'order/assign', 'confirm-accept')).toMatchObject({total_amount: 1234})
    await expect(btn(page, 'order-action')).toBeVisible()
    const after = await orders()
    expect(after).toHaveLength(before.length + 1)
    const assigned = after.find((row: { status: number }) => row.status === 0)
    expect(assigned).toMatchObject({ total_amount: 1234, plan_id: 2 })
    const row = page.locator('tbody tr').filter({ hasText: '12.34 EUR' })
    await page.reload()
    await expect(row).toHaveCount(1)
    const date = await row.locator('td').last().innerText()
    expect(date).toMatch(/\d{2}:\d{2}/)
    await row.getByTestId('order-action').click()
    await btn(page, 'order-cancel').click()
    await expect(btn(page, 'confirm-dialog')).toContainText('12.34 EUR')
    await saved(page, 'order/cancel', 'confirm-accept')
    await expect(btn(page, 'confirm-dialog')).toBeHidden()
    await page.reload()
    await expect(row.locator('td').last()).toHaveText(date)
    const final = await orders()
    expect(final).toHaveLength(after.length)
    expect(final.find((r: { id: number }) => r.id === assigned.id)).toMatchObject({
      status: 2, total_amount: 1234, created_at: assigned.created_at, trade_no: assigned.trade_no,
    })
  })

  test('P12.4 one ticket reply survives reload and switching to the old interface', async ({ request, page }) => {
    await signIn(request, page)
    await page.goto(path('ticket/1'))
    const text = 'P12 reply · پاسخ'
    await btn(page, 'ticket-reply').fill(text)
    await saved(page, 'ticket/reply', 'ticket-send')
    const messages = btn(page, 'ticket-message')
    await expect(messages).toHaveCount(2)
    const time = await messages.last().locator('time').getAttribute('datetime')
    expect(time).toBeTruthy()
    await page.reload()
    await expect(messages).toHaveCount(2)
    await expect(messages.last()).toContainText(text)
    await expect(messages.last().locator('time')).toHaveAttribute('datetime', time!)
    await page.goto(old('ticket/1'))
    await expect(page.getByText(text, { exact: true })).toHaveCount(1)
  })
}
