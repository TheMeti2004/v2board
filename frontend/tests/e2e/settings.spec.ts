import { expect, test } from '@playwright/test'
import { isolate, signIn, state } from './session'
import { api, btn, path, saved } from './admin'

test.beforeEach(isolate)

test('system settings only save the selected change and recover the original site value', async ({ request, page }) => {
  await state(request)
  const token = await signIn(request, page)
  const read = () => api(request, token, 'test-admin/config/fetch')
  const original = await read()
  const name = btn(page, 'system-app_name')
  await page.goto(path('config/system'))
  await expect(name).toHaveValue(original.site.app_name)
  await name.fill('Unsaved')
  await btn(page, 'system-cancel').click()
  await expect(name).toHaveValue(original.site.app_name)
  await api(request,token,'test-admin/config/save',{show_subscribe_method:2,show_subscribe_expire:0},422)
  for (const app_name of ['پنل آزمایشی P4', original.site.app_name]) {
    await name.fill(app_name)
    const data = await saved(page, 'config/save', 'system-save')
    expect(data).toEqual({app_name})
    await expect(btn(page, 'system-save')).toHaveCount(0)
    const active = await state(request)
    expect([active.siteName, active.effectiveName]).toEqual([app_name, app_name])
    const current = await read()
    expect(current).toEqual({...original, site: {...original.site, app_name}})
  }
  await expect(page.getByRole('tab')).toHaveCount(11)
  for (const tab of ['safe','subscribe','deposit','ticket','invite','frontend','server','app','email']) {
    await btn(page, 'system-tab-' + tab).click()
    await expect(btn(page,'system-tab-' + tab)).toHaveAttribute('aria-selected', 'true')
  }
  let emails = 0
  await page.route('**/config/testSendMail', route => {
    emails++
    return route.fulfill({ json: { data: true, log: { error: 'Test failure' } } })
  })
  await btn(page,'system-test-mail').click()
  await btn(page,'confirm-cancel').click()
  expect(emails).toBe(0)
  await btn(page,'system-test-mail').click()
  await saved(page, 'config/testSendMail', 'confirm-accept')
  await expect(page.locator('.ant-alert-error[role=alert]')).toBeVisible()
  expect(emails).toBe(1)
  await page.route('**/config/fetch', async route => {
    const data = {...original, telegram: {...original.telegram, telegram_bot_token: 'fixture-only'}}
    await route.fulfill({ json: {data} })
  })
  await page.reload()
  await btn(page,'system-tab-telegram').click()
  await expect(btn(page,'system-telegram_bot_token')).toHaveValue('')
  await page.route('**/config/setTelegramWebhook', route => route.fulfill({ json: {data: true} }))
  await btn(page,'system-webhook').click()
  expect(await saved(page,'config/setTelegramWebhook','confirm-accept')).toEqual({})
})

test('theme round-trips UTF-8 and preserves the other fields, including a separate custom theme', async ({ request, page }) => {
  const token = await signIn(request, page)
  const read = () => api(request, token, 'test-admin/theme/getThemeConfig', { name: 'default' })
  const before = await read()
  await page.goto(path('config/theme'))
  const card = page.locator('[data-theme="default"]')
  await expect(card.getByTestId('theme-activate')).toBeDisabled()
  await card.getByTestId('theme-customize').click()
  const color = btn(page,'theme-theme_color')
  await expect(color).toHaveValue(before.theme_color)
  for (const theme_color of ['green', before.theme_color]) {
    await color.selectOption(theme_color)
    const body = await saved(page,'theme/saveThemeConfig','theme-save')
    expect(body.name).toBe('default')
    expect(JSON.parse(Buffer.from(body.config,'base64').toString('utf8'))).toMatchObject({theme_color})
    await expect(btn(page,'theme-dialog').getByRole('status')).toBeVisible()
    expect(await read()).toEqual({...before, theme_color})
  }
  await btn(page,'theme-close').click()
  const custom = {name:'Demo',description:'تست',version:'1',configs:[
    {field_name:'text',field_type:'input',label:'Text',default_value:'old'},
  ]}
  await page.route('**/theme/getThemes',route=>route.fulfill({ json:{data:{themes:{custom},active:'custom'}} }))
  await page.route('**/theme/getThemeConfig',route=>route.fulfill({ json:{data:{text:'old',extra:0}} }))
  await page.route('**/theme/saveThemeConfig',route=>route.fulfill({ json:{data:{text:'سلام',extra:0}} }))
  await page.reload()
  await btn(page,'theme-customize').click()
  await btn(page,'theme-text').fill('سلام')
  const body = await saved(page,'theme/saveThemeConfig','theme-save')
  expect(body.name).toBe('custom')
  expect(JSON.parse(Buffer.from(body.config,'base64').toString('utf8'))).toEqual({text:'سلام',extra:0})
  expect(await read()).toEqual(before)
})
