import { expect, test, type Page, type Locator } from '@playwright/test'
import { customer, respond } from './customer'
import { isolate, origin, signIn } from './session'

test.use({ locale: 'en-US', reducedMotion: 'reduce', timezoneId: 'Asia/Tokyo',
  extraHTTPHeaders: { 'X-E2E-Panel-Time': 'enabled', 'X-E2E-Panel-Language': 'enabled' } })
test.beforeEach(isolate)

const path = (ui: string, route: string) => origin + '/test-admin?ui=' + ui + '#/' + route
const repeated = 1793514600
const instant = 1797627600
const capture = async (target: Locator, name: string) => {
  if (process.env.P115_CAPTURE) await target.screenshot({path: process.env.P115_CAPTURE + '/' + name + '.png', animations:'disabled'})
}

async function zone(page: Page, timeZone = 'America/New_York') {
  await page.route(url => url.origin === origin && ['/test-admin', '/'].includes(url.pathname), async route => {
    const response = await route.fetch({maxRedirects:0})
    const body = (await response.text()).replace(/preferences: (\{[^\n]+\}),/, (_, json) => {
      const policy = JSON.parse(json)
      policy.display = {timeZone, preserveLegacy:false, calendar:'gregory', hourCycle:'h23', dateFormat:'YMD'}
      return 'preferences: ' + JSON.stringify(policy) + ','
    })
    await route.fulfill({response,body})
  })
}

function monitor(page: Page) {
  const issues: string[] = []
  page.on('pageerror', e => issues.push(e.message))
  page.on('console', m => { if (['error','warning'].includes(m.type())) issues.push(m.text().slice(0,120)) })
  page.on('response', r => { if (r.status() >= 400) issues.push(r.status() + ' ' + new URL(r.url()).pathname) })
  return async (url: string) => {
    await expect(page).toHaveURL(url)
    await expect(page).toHaveTitle(/\S/)
    await expect(page.locator('vite-error-overlay, #webpack-dev-server-client-overlay')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    expect(issues).toEqual([])
  }
}

for (const ui of ['preview', 'legacy']) {
  test('P11.5 save, preview and restore display in ' + ui, async ({page,request}) => {
    const token = await signIn(request,page)
    const headers = {Authorization:token}
    const api = '/api/v1/test-admin/config/'
    const read = async () => (await (await request.get(api + 'fetch?key=panel_preferences',{headers})).json()).data.panel_preferences
    const original = await read()
    const writes: unknown[] = []
    const finish = monitor(page)
    page.on('request', r => { if (r.url().endsWith(api + 'save')) writes.push(r.postDataJSON()) })
    const fa = ui === 'legacy'
    if (fa) {
      await page.addInitScript(() => localStorage.setItem('v2board.admin.language.v1', 'fa-IR'))
      await page.setViewportSize({ width: 390, height: 1280 })
    }
    const url = path(ui,'config/system')
    await page.goto(url)
    const field = (key: string) => page.getByTestId('display-' + key)
    const button = (key: string) => page.getByTestId('languages-' + key)
    await expect(field('zone')).toBeVisible()
    await field('zone').selectOption('Asia/Tehran')
    await expect(field('draft')).toContainText('2026-12-15 15:30:00 Asia/Tehran')
    await button('cancel').click()
    expect(writes).toEqual([])
    await expect(field('zone')).toHaveValue(original.display.preserveLegacy ? '' : original.display.timeZone)
    try {
      await field('zone').selectOption('Asia/Tehran')
      await field('hour').selectOption('h12')
      await field('date').selectOption('DMY')
      await expect(field('draft')).toContainText('15-12-2026 03:30:00 PM Asia/Tehran')
      await expect(field('draft')).toContainText('14-01-2027 03:30:00 PM Asia/Tehran')
      await expect(button('zone')).toHaveText('Asia/Shanghai')
      await capture(page.getByTestId('languages'),ui+'-settings')
      const display = {timeZone:'Asia/Tehran', dateFormat:'DMY', hourCycle:'h12'}
      const verified = page.waitForResponse(r => r.url().endsWith(api+'fetch?key=panel_preferences'))
      await button('save').click()
      await verified
      await expect(field('site')).toContainText('15-12-2026 03:30:00 PM Asia/Tehran')
      expect(writes).toEqual([{panel_preferences:{version:original.version,display}}])
      await page.reload()
      await expect(field('zone')).toHaveValue('Asia/Tehran')
      await finish(url)
      await page.goto(path(ui, 'dashboard'))
      await expect(page.getByTestId('report-zone')).toContainText('Asia/Shanghai')
      expect(await page.evaluate(() => window.panelTime.format(1797627600))).toBe('19-12-2026 12:30:00 AM Asia/Tehran')
    } finally {
      const restore = async (display: object) => {
        const version = (await read()).version
        expect((await request.post(api+'save',{headers,data:{panel_preferences:{version,display}}})).status()).toBe(200)
      }
      const {timeZone,dateFormat,hourCycle,preserveLegacy} = original.display
      await restore({timeZone,dateFormat,hourCycle})
      if (preserveLegacy) await restore({timeZone:null})
      expect(await read()).toEqual(original)
    }
  })

  test('P11.5 operational totals and chart days survive language and zone changes ' + ui, async ({page,request}) => {
    await signIn(request,page)
    const url = path(ui,'dashboard')
    const finish = monitor(page)
    async function read(timeZone: string, locale: string) {
      await zone(page,timeZone)
      const chart = page.waitForResponse(r => r.url().includes('/test-admin/stat/getOrder'))
      await page.goto(url)
      await expect(page.locator('html')).toHaveAttribute('lang',locale)
      await expect(page.getByTestId('report-zone')).toContainText('Asia/Shanghai')
      await expect(page.locator('.v2board-stats-bar .fs-3')).toHaveCount(4)
      await expect(page.locator('.v2board-stats-bar .display-4').nth(1)).toHaveText(/\d+\.\d{2}\S+/)
      const rows = (await (await chart).json()).data
      expect(rows.length).toBeGreaterThan(0)
      expect(await page.evaluate(() => window.panelTime.zone())).toBe(timeZone)
      return {
        rows,
        today: await page.locator('.v2board-stats-bar .display-4').nth(1).textContent(),
        monthly: await page.locator('.v2board-stats-bar .fs-3').allTextContents(),
      }
    }
    const base = await read('UTC','en-US')
    await page.evaluate(() => localStorage.setItem('v2board.admin.language.v1','fa-IR'))
    await page.goto('about:blank')
    expect(await read('Asia/Tehran','fa-IR')).toEqual(base)
    await finish(url)
  })

  test('P11.5 user order ignores Tokyo and does not change amount ' + ui, async ({page,request}) => {
    await customer(request,page,2)
    await zone(page,'Asia/Tehran')
    const finish = monitor(page)
    await respond(page,'user/order/fetch',[{trade_no:'P11-TIME',plan:{name:'Demo Premium'},status:3,
      period:'month_price',created_at:instant,total_amount:12345,handling_amount:0}])
    const url = origin + '/?ui=' + ui + '#/order'
    await page.goto(url)
    const row = page.locator('.ant-table-body tr').filter({ hasText: 'P11-TIME' })
    await expect(row).toContainText('2026-12-19 00:30 Asia/Tehran')
    await expect(row).toContainText('123.45')
    await finish(url)
  })

  for (const edit of [false,true]) test('P11.5 ' + (edit ? 'gap and overlap' : 'unchanged second occurrence') + ' ' + ui, async ({page,request}) => {
    await signIn(request,page)
    await zone(page)
    const finish = monitor(page)
    const writes: number[] = []
    await page.route('**/test-admin/user/getUserInfoById?*',async route => {
      const response = await route.fetch()
      const json = await response.json()
      json.data.expired_at = edit ? instant : repeated
      await route.fulfill({response,json})
    })
    await page.route('**/test-admin/user/update',route => {
      writes.push(Number(route.request().postDataJSON().expired_at))
      return route.fulfill({json:{data:true}})
    })
    const url = path(ui,'user')
    await page.goto(url)
    if (ui === 'legacy') {
      await page.locator('.ant-table-tbody .ant-dropdown-trigger:visible').first().click()
      await page.locator('.ant-dropdown:visible .ant-dropdown-menu-item').filter({hasText:'Edit'}).first().click()
    } else {
      await page.getByTestId('user-row-actions').first().click()
      await page.getByTestId('user-edit').click()
    }
    const field = page.locator('.panel-time-field:visible')
    const date = field.locator('input')
    const submit = page.locator('.ant-drawer-open .v2board-drawer-action .ant-btn-primary, [form=edit-user]').first()
    await expect(date).toHaveValue(edit ? '2026-12-18T16:00' : '2026-11-01T01:30')
    await expect(field).toContainText('America/New_York')
    if (edit) {
      await date.fill('2026-03-08T02:30')
      await expect(field).toContainText('does not exist')
      await submit.click()
      await date.fill('2026-11-01T01:30')
      await expect(field.locator('select')).toHaveValue('')
      await expect(field.locator('option')).toHaveText(['Choose UTC offset','UTC-04:00','UTC-05:00'])
      await submit.click()
      expect(writes).toEqual([])
      await expect(field.locator('select')).toBeFocused()
      await capture(field,ui+'-fold')
      await field.locator('select').selectOption(String(repeated-3600))
    } else await expect(field.locator('select')).toHaveValue(String(repeated))
    await submit.click()
    await expect.poll(() => writes).toEqual([edit ? repeated-3600 : repeated])
    await finish(url)
  })

  test('P11.5 subscription duration and operational traffic day ' + ui, async ({page,request}) => {
    await customer(request,page)
    const finish = monitor(page)
    await zone(page,'UTC')
    await respond(page,'user/getSubscribe',{email:'sample@example.test',plan_id:1,plan:{id:1,name:'Sample plan',renew:1,show:1},u:20,d:80,
      transfer_enable:100,expired_at:instant,device_limit:2,alive_ip:1,allow_new_period:1,reset_day:4,subscribe_url:origin+'/demo'})
    await respond(page,'user/stat/getTrafficLog',[{record_at:instant,u:2048,d:1024,server_rate:'1.50'}])
    const url = origin + '/?ui=' + ui + '#/'
    await page.goto(url+'dashboard')
    const summary = page.getByText(/2026-12-18 21:00:00 UTC/)
    await expect(summary.first()).toBeVisible()
    await expect(summary.first()).toContainText(/3 days|3 day/)
    await page.goto(url+'traffic')
    await expect(page.locator('tbody').first()).toContainText('2026-12-19 Asia/Shanghai')
    await expect(page.locator('tbody').first()).toContainText('4.50 KB')
    await finish(url+'traffic')
  })

  for (const today of [true,false]) test('P11.5 date filter ' + (today ? 'today ' : 'repeated hour ') + ui, async ({page,request}) => {
    await signIn(request,page)
    await zone(page)
    const url = path(ui,'user')
    await page.goto(url)
    await expect(page.locator('tbody td').first()).toBeVisible()
    if (ui === 'legacy') {
      await page.getByText('Filters',{exact:true}).first().click()
      await page.getByText('Add condition',{exact:true}).click()
      await page.locator('.ant-drawer-open .ant-select').first().click()
      await page.locator('.ant-select-dropdown:visible').getByText('Expires',{exact:true}).click()
    } else {
      await page.getByTestId('user-filters').click()
      await page.locator('#record-filters button.w-100').click()
      await page.locator('#filter-0-key').selectOption('expired_at')
    }
    const field = page.locator('.panel-time-field:visible')
    if (today) {
      await page.getByRole('button',{name:'Today',exact:true}).click()
      await expect(field.first().locator('input')).toHaveValue('2026-12-15T00:00')
      await expect(field.last().locator('input')).toHaveValue('2026-12-16T00:00')
    } else {
      await field.locator('input').fill('2026-11-01T01:30')
      await field.locator('select').selectOption(String(repeated))
    }
    const result = page.waitForRequest(r => r.url().includes('/test-admin/user/fetch?'))
    await page.locator('.ant-drawer-open .v2board-drawer-action .ant-btn-primary, [form=record-filters]').first().click()
    const params = new URL((await result).url()).searchParams
    expect(params.get('filter[0][key]')).toBe('expired_at')
    expect(params.get('filter[0][value]')).toBe(String(today ? Date.parse('2026-12-15T05:00Z') / 1000 : repeated))
    if (today) {
      expect(params.get('filter[0][condition]')).toBe('>=')
      expect(params.get('filter[1][condition]')).toBe('<')
      expect(params.get('filter[1][value]')).toBe(String(Date.parse('2026-12-16T05:00Z') / 1000))
    }
  })

  for (const kind of ['coupon','giftcard']) for (const edit of [false,true]) test(
    'P11.5 ' + (edit ? 'edit validity of ' : 'preserve both endpoints of ') + kind + ' ' + ui, async ({page,request}) => {
    await signIn(request,page)
    await zone(page)
    const finish = monitor(page)
    const row = {id:21,name:'Time sample',code:'P11',type:1,show:1,value:899,started_at:repeated,ended_at:instant+15,
      limit_use:3,limit_use_with_user:null,limit_period:null,limit_plan_ids:null,plan_id:null}
    await page.route('**/test-admin/'+kind+'/fetch*',route => route.fulfill({json:{data:[row],total:1}}))
    const save = '**/test-admin/'+kind+'/generate'
    const writes: unknown[] = []
    await page.route(save,route => {
      writes.push(route.request().postDataJSON())
      return route.fulfill({json:{data:true}})
    })
    const url = path(ui,kind)
    await page.goto(url)
    await expect(page.locator('tbody').first()).toContainText('UTC-05:00')
    if (ui === 'legacy') await page.locator('.ant-table-fixed-right tbody').getByText('Edit',{exact:true}).first().click()
    else await page.getByTestId(kind+'-edit').first().click()
    const fields = page.locator('.panel-time-field:visible input')
    await expect(fields.first()).toHaveValue('2026-11-01T01:30')
    await expect(fields.last()).toHaveValue('2026-12-18T16:00:15')
    const button = ui === 'legacy' ? page.locator('.ant-modal-footer .ant-btn-primary') : page.getByTestId(kind+'-save')
    if (edit) {
      await fields.first().fill('2026-03-08T02:30')
      await button.click()
      await expect(page.locator('.panel-time-field [role=alert]').first()).toContainText('does not exist')
      await fields.first().fill('2026-12-19T10:00')
      await button.click()
      await expect(fields.first()).toBeVisible()
      expect(writes).toEqual([])
      await fields.first().fill('2026-11-01T01:30')
      await button.click()
      await expect(page.locator('.panel-time-field select:visible')).toBeFocused()
      await page.locator('.panel-time-field select:visible').selectOption(String(repeated-3600))
      await fields.last().fill('2026-12-19T16:00:15')
    }
    const submitted = page.waitForRequest(save)
    await button.click()
    const values = (await submitted).postDataJSON()
    expect([Number(values.started_at),Number(values.ended_at),Number(values.value)]).toEqual(edit ? [repeated-3600,instant+86415,899] : [repeated,instant+15,899])
    expect(writes).toHaveLength(1)
    await finish(url)
  })
}

test.describe('independent rollout', () => {
  test.use({extraHTTPHeaders:{'X-E2E-Panel-Time':'enabled','X-E2E-Panel-Language':'disabled'}})
  for (const ui of ['preview','legacy']) test('P11.5 time only, no language controls ' + ui, async ({page,request}) => {
    await signIn(request,page)
    const finish = monitor(page)
    const url = path(ui,'config/system')
    await page.setViewportSize({width:320,height:900})
    await page.goto(url)
    await expect(page.getByTestId('languages-admin-default')).toHaveCount(0)
    await page.getByTestId('display-zone').selectOption('UTC')
    await expect(page.getByTestId('display-draft')).toContainText('2026-12-15 12:00:00 UTC')
    await page.getByTestId('languages-cancel').click()
    await expect(page.getByTestId('languages-save')).toBeDisabled()
    await finish(url)
  })
})
