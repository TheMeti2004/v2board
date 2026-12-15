import { expect, test } from '@playwright/test'
import { isolate, login, signIn, state } from './session'
import { api, btn, path, response, saved } from './admin'

test.beforeEach(isolate)

for (const kind of ['coupon', 'giftcard'] as const) {
  test(kind + ' creates, validates, edits, copies, exports two codes and deletes', async ({ request, page }) => {
    await state(request)
    const token = await signIn(request, page)
    const user = await login(request, 4)
    const field = (key: string) => btn(page, kind + '-' + key)
    const code = kind === 'coupon' ? 'P4-DEMO' : 'P4-EXPIRED'
    const list = () => api(request, token, 'test-admin/' + kind + '/fetch')
    // Test the clipboard contract without changing the developer's clipboard.
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: async (value: string) => { document.documentElement.dataset.copied = value },
    } }))
    await page.route('**/config/fetch?key=site', route => route.fulfill({ json: { data: { site: { currency_symbol: '€' } } } }))
    await page.goto(path(kind))
    async function draft() {
      await field('add').click()
      await field('name').fill('P4, نمونه')
      await field('started_at').fill('2020-01-01T10:00')
      await field('ended_at').fill(kind === 'coupon' ? '2036-01-01T10:00' : '2021-01-01T10:00')
      await field('limit_use').fill('4')
      await field('type').selectOption('1')
      await field('value').fill('4.25')
    }
    await draft()
    await field('code').fill(code)
    await expect(field('dialog')).toContainText('€')
    if (kind === 'giftcard') {
      await field('type').selectOption('5')
      await field('plan_id').selectOption('1')
      await field('type').selectOption('4')
      await expect(field('value')).toBeDisabled()
      await expect(field('plan_id')).toHaveCount(0)
      await field('type').selectOption('1')
      await field('value').fill('4.25')
    } else {
      await field('limit_use_with_user').fill('1')
      await field('limit_plan_ids').selectOption(['1','2'])
      await field('limit_period').selectOption(['month_price','reset_price'])
    }
    await page.screenshot({path: 'test-results/P4-' + kind + '-form.png', animations:'disabled'})
    const body = await saved(page, kind + '/generate', kind + '-save')
    expect(body).toMatchObject({ name: 'P4, نمونه', code, value: 425, limit_use: 4 })
    await expect(field('dialog')).toHaveCount(0)
    await expect(field('copy')).toBeEnabled()
    await expect(page.locator('tbody tr')).toContainText('P4, نمونه')
    if (kind === 'giftcard') await expect(page.locator('tbody')).toContainText('€')
    await page.setViewportSize({width:390,height:844})
    // Keep the cell under test visible to the left of the sticky action buttons.
    const column = kind === 'giftcard' ? 4 : 3
    await page.locator('tbody td:nth-child(' + column + ')').evaluate(cell =>
      cell.scrollIntoView({block: 'nearest', inline: 'start'}))
    await page.screenshot({path:'test-results/P4-' + kind + '-populated.png',animations:'disabled'})
    await page.setViewportSize({width:1440,height:900})
    await field('copy').click()
    await expect(page.locator('html')).toHaveAttribute('data-copied', code)
    const [row] = await list()
    expect(row).toMatchObject({ code, value: 425, limit_use: 4 })
    await api(request, token, 'test-admin/' + kind + '/generate', body, 422)
    if (kind === 'giftcard') {
      const before = await api(request, user, 'user/info')
      await api(request, user, 'user/redeemgiftcard', { giftcard: code }, 500)
      expect((await api(request, user, 'user/info')).balance).toBe(before.balance)
      expect((await list())[0].limit_use).toBe(4)
    } else {
      await saved(page, 'coupon/show', 'coupon-show')
      await api(request, user, 'user/coupon/check', { code, plan_id: 3 }, 500)
      expect((await api(request, user, 'user/coupon/check', {code, plan_id: 1})).value).toBe(425)
    }
    await field('edit').click()
    await field('type').selectOption('2')
    await field('value').fill('25')
    await saved(page, kind + '/generate', kind + '-save')
    await expect(field('dialog')).toHaveCount(0)
    expect((await list())[0]).toMatchObject({ id: row.id, type: 2, value: 25 })
    await field('delete').click()
    await saved(page, kind + '/drop', 'confirm-accept')
    await expect(field('copy')).toHaveCount(0)
    await draft()
    await field('generate_count').fill('2')
    const download = page.waitForEvent('download')
    const exported = response(page, kind + '/generate')
    await field('save').click()
    const result = await exported
    expect(result.status()).toBe(200)
    expect(result.headers()['content-type']).toContain('text/csv')
    const lines = (await result.text()).trim().split(/\r?\n/)
    expect(lines).toHaveLength(3)
    expect(lines[1]).toContain('"P4, نمونه"')
    expect((await download).suggestedFilename()).toMatch(/\.csv$/i)
    const created = await list()
    expect(created).toHaveLength(2)
    expect(created[0].code).not.toBe(created[1].code)
    for (const card of created) {
      expect(lines.join('\n')).toContain(card.code)
      await api(request, token, 'test-admin/' + kind + '/drop', { id: card.id })
    }
    expect(await list()).toHaveLength(0)
  })
}
