import { writeFileSync } from 'node:fs'
import { test, expect, type Page, type APIRequestContext, type Locator } from '@playwright/test'
import { isolate, login, preview, rows, signIn, state } from './session'

const byId = (page: Page, id: number) => page.locator('[data-row-key="' + id + '"]')
const field = (page: Page, name: string) => page.locator('[name="' + name + '"]')
const button = (page: Page, id: string) => page.getByTestId(id)
const json = async (request: APIRequestContext, token: string, key: string) => {
  const response = await request.get('/api/v1/' + key, { headers:{ Authorization: token }, maxRedirects: 0 })
  expect(response.status(), key).toBe(200)
  return (await response.json()).data
}
async function ready(page: Page) {
  await page.goto(preview)
  await expect(button(page, 'plan-add')).toBeEnabled()
  await expect(rows(page)).toHaveCount(3)
}

async function menu(page: Page, row: Locator, action: 'edit'|'delete', context = false) {
  if (context) await row.locator('td').nth(3).click({ button:'right' })
  else await row.getByTestId('plan-actions').click()
  await button(page, 'plan-' + action).click()
}

async function change(page: Page, route: string, act: () => Promise<unknown>, status = 200) {
  const response = page.waitForResponse(r => r.url().endsWith('/test-admin/' + route) &&
    r.request().method() === 'POST')
  await act()
  const saved = await response
  expect(saved.status(), route).toBe(status)
  await expect(button(page, 'plan-add')).toBeEnabled()
  return saved.request().postDataJSON()
}

test.beforeEach(isolate)

test('plan table, actions, drawer and group fit all nine locale and viewport combinations', async ({request,page}) => {
  test.setTimeout(80000)
  await signIn(request,page)
  await ready(page)
  for (const locale of ['en-US','fa-IR','zh-CN']) {
    await page.locator('.admin-language select').selectOption(locale)
    await expect(page.locator('html')).toHaveAttribute('lang', locale)
    for (const [width,height] of [[1440,900],[768,1024],[390,844]] as const) {
      await page.setViewportSize({width,height})
      const prefix = 'test-results/P2-' + locale + '-' + width
      const shot = async (label:string) => {
        await page.evaluate(() => document.fonts.ready)
        if (locale !== 'zh-CN') {
          // The language switcher intentionally lists each language in its own script.
          const text = await page.locator('#root').innerText()
          expect(text.replace('简体中文', '')).not.toMatch(/[\u4e00-\u9fff]/)
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
        await page.screenshot({path:prefix+'-'+label+'.png',animations:'disabled',caret:'hide'})
      }
      const actions = byId(page,1).getByTestId('plan-actions')
      await expect(actions).toBeInViewport()
      await expect(page.locator('th')).toHaveCount(17)
      await shot('initial')
      await actions.click()
      await expect(button(page,'plan-edit')).toBeInViewport()
      await shot('actions')
      await button(page,'plan-edit').click()
      await expect(field(page,'name')).toHaveValue('Demo Basic')
      await expect(button(page,'plan-save')).toBeInViewport()
      await shot('edit')
      await button(page,'plan-cancel').click()
      await button(page,'plan-add').click()
      await expect(field(page,'name')).toHaveValue('')
      await shot('new')
      await field(page,'speed_limit').scrollIntoViewIfNeeded()
      await expect(field(page,'speed_limit')).toBeInViewport()
      await shot('limits')
      await button(page,'group-add').click()
      await expect(button(page,'group-save')).toBeInViewport()
      await shot('group')
      await page.keyboard.press('Escape')
      await expect(button(page,'group-dialog')).toHaveCount(0)
      await button(page,'plan-close').click()
      await expect(button(page,'plan-drawer')).toHaveCount(0)
    }
  }
})

test('create group in a draft, add, edit and delete only a disposable plan', async ({ request, page }) => {
  const token = await signIn(request, page)
  const before = await state(request)
  const posts: string[] = []
  page.on('request', r => { if (r.method() === 'POST') posts.push(r.url()) })
  await ready(page)
  await button(page, 'plan-add').click()
  await button(page,'plan-cancel').focus()
  await page.keyboard.press('Tab')
  await expect(button(page,'plan-save')).toBeFocused()
  await expect(button(page,'plan-save')).not.toHaveCSS('outline-color', 'rgb(255, 255, 255)')
  await button(page, 'plan-save').click()
  await expect(button(page,'plan-drawer')).toBeVisible()
  // Validation focuses the first invalid input in the next animation frame.
  await expect(field(page,'name')).toBeFocused()
  expect(posts).toHaveLength(0)
  await field(page, 'name').fill('P2 اشتراک')
  await field(page, 'month_price').fill('5.25')
  await expect(field(page,'month_price')).toHaveValue('5.25')
  await field(page, 'quarter_price').fill('0')
  await field(page, 'content').fill('First description')
  await field(page, 'transfer_enable').fill('20')
  await field(page, 'reset_traffic_method').selectOption('0')
  await button(page, 'plan-save').click()
  await expect(field(page,'group_id')).toBeFocused()
  await expect(field(page,'month_price')).toHaveValue('5.25')
  expect(posts).toHaveLength(0)
  await button(page,'group-add').click()
  await button(page,'group-name').fill('Will not be created')
  await button(page,'group-cancel').click()
  await expect(field(page,'name')).toHaveValue('P2 اشتراک')
  await button(page,'group-add').click()
  await button(page,'group-name').fill('P2 Group')
  await page.route('**/server/group/save', route => route.fulfill({ status:422, json:{message:'Group failed'} }), {times:1})
  await button(page,'group-save').click()
  await expect(button(page,'group-dialog').getByRole('alert')).toBeVisible()
  await button(page,'group-save').click()
  await expect(button(page,'group-dialog')).toHaveCount(0)
  await expect(field(page,'group_id')).toHaveValue('3')
  await expect(field(page,'month_price')).toHaveValue('5.25')
  const create = await change(page, 'plan/save', () => button(page, 'plan-save').dblclick())
  expect(create).toMatchObject({name:'P2 اشتراک',month_price:525, quarter_price:0, year_price:null,
    reset_traffic_method:0, transfer_enable:20, group_id:3})
  expect(create).not.toHaveProperty('id')
  expect(create).not.toHaveProperty('force_update')
  expect(posts.filter(p => p.endsWith('/plan/save'))).toHaveLength(1)
  await expect(rows(page)).toHaveCount(4)
  const row = rows(page).filter({hasText:'P2 اشتراک'})
  const id = Number(await row.getAttribute('data-row-key'))
  expect(id).toBeGreaterThan(3)
  await page.locator('.admin-language select').selectOption('fa-IR')
  await expect(page.locator('html')).toHaveAttribute('lang', 'fa-IR')
  await expect(byId(page,id)).toContainText('P2 اشتراک')
  await page.locator('.admin-language select').selectOption('en-US')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US')
  await expect(byId(page,id)).toContainText('P2 اشتراک')
  await menu(page, row,'edit',true)
  await expect(field(page,'month_price')).toHaveValue('5.25')
  await expect(field(page,'quarter_price')).toHaveValue('0')
  await expect(field(page,'year_price')).toHaveValue('')
  await expect(field(page,'content')).toHaveValue('First description')
  await field(page,'name').fill('P2 Updated')
  await field(page,'month_price').fill('')
  await field(page,'two_year_price').fill('9.345')
  await field(page,'capacity_limit').fill('6')
  await field(page,'reset_traffic_method').selectOption('4')
  await page.route('**/plan/save', route => route.fulfill({status:422, json:{message:'Internal detail'}}), {times:1})
  await button(page,'plan-save').click()
  await expect(button(page,'plan-drawer').getByRole('alert')).toBeVisible()
  await expect(field(page,'name')).toHaveValue('P2 Updated')
  const edit = await change(page, 'plan/save', () => button(page,'plan-save').click())
  expect(edit).toMatchObject({id,month_price:null,two_year_price:935,capacity_limit:6,reset_traffic_method:4})
  const updated = byId(page,id)
  await expect(updated).toContainText('P2 Updated')
  const plans = await json(request, token, 'test-admin/plan/fetch')
  expect(plans).toHaveLength(4)
  const persisted = plans.find((p: { id:number }) => p.id === id)
  expect(persisted).toMatchObject(edit)
  await menu(page,updated,'edit')
  await field(page,'name').fill('discard')
  await button(page,'plan-cancel').click()
  await expect(updated).toContainText('P2 Updated')
  for (const context of [false,true]) {
    await menu(page,updated,'delete',context)
    await expect(button(page,'confirm-dialog')).toContainText('P2 Updated')
    await button(page,'confirm-cancel').focus()
    await page.keyboard.press('Tab')
    await expect(button(page,'confirm-accept')).toBeFocused()
    await expect(button(page,'confirm-accept')).not.toHaveCSS('outline-color', 'rgb(255, 255, 255)')
    await button(page,'confirm-cancel').click()
  }
  expect(posts.filter(p => p.endsWith('/plan/drop'))).toHaveLength(0)
  await menu(page,updated,'delete')
  const drop = await change(page, 'plan/drop', () => button(page,'confirm-accept').click())
  expect(drop).toEqual({id})
  await expect(updated).toHaveCount(0)
  expect((await state(request)).plans).toEqual(before.plans)
  expect((await state(request)).users).toEqual(before.users)
  // Only the synthetic plan fields. Never include request headers or full API responses.
  const project = ({id,name,group_id,month_price,quarter_price,two_year_price,capacity_limit}: Record<string,unknown>) =>
    ({id,name,group_id,month_price,quarter_price,two_year_price,capacity_limit})
  writeFileSync('test-results/plan-crud.json', JSON.stringify({
    create:project(create), edit:project(edit), readAfterEdit:project(persisted), drop,
    remaining:before.plans,
  }, null, 2) + '\n')
})

test('both delete paths retain plans with subscribers or an order', async ({ page,request }) => {
  await signIn(request,page)
  await ready(page)
  for (const [id,context,reason] of [[1,false,'subscribers'],[2,true,'orders']] as const) {
    await menu(page,byId(page,id),'delete',context)
    const post = await change(page,'plan/drop', () => button(page,'confirm-accept').click(),500)
    expect(post).toEqual({id})
    await expect(page.getByRole('alert')).toContainText(reason)
    await expect(rows(page)).toHaveCount(3)
    if (await button(page,'confirm-dialog').count()) await button(page,'confirm-cancel').click()
  }
})

test('opt-in is reset on cancellation and applies only confirmed limits to matching users', async ({request,page}) => {
  const token = await signIn(request,page)
  const setup = await request.post('/api/v1/test-admin/plan/save', {
    headers: { authorization: token, accept:'application/json' }, maxRedirects:0,
    data: { id:3, name:'Demo Ultimate', group_id:1, transfer_enable:200, speed_limit:40, device_limit:3 },
  })
  expect(setup.status()).toBe(200)
  await ready(page)
  const before = (await state(request)).users
  const flag = field(page, 'force_update')
  for (const close of ['plan-cancel', 'plan-close']) {
    await menu(page,byId(page,3),'edit')
    await expect(flag).not.toBeChecked()
    await flag.check()
    await button(page,close).click()
  }
  await menu(page,byId(page,3),'edit',true)
  await expect(flag).not.toBeChecked()
  await flag.check()
  await flag.uncheck()
  const first = await change(page,'plan/save', () => button(page,'plan-save').click())
  expect(first).not.toHaveProperty('force_update')
  expect(first).toMatchObject({speed_limit:40,device_limit:3})
  expect((await state(request)).users).toEqual(before)
  await menu(page,byId(page,3),'edit')
  await flag.check()
  await field(page,'group_id').selectOption('2')
  await field(page,'transfer_enable').fill('80')
  await field(page,'speed_limit').fill('')
  await button(page,'plan-save').click()
  await button(page,'confirm-cancel').click()
  expect((await state(request)).users).toEqual(before)
  await flag.check()
  await button(page,'plan-save').click()
  const post = await change(page,'plan/save', () => button(page,'confirm-accept').click())
  expect(post).toMatchObject({id:3,force_update:1,speed_limit:null,device_limit:3,group_id:2,transfer_enable:80})
  expect((await state(request)).users).toEqual(before.map((u:{plan_id:number|null}) =>
    u.plan_id === 3 ? {...u, group_id:2,transfer_enable:80*2**30,speed_limit:null,device_limit:3} : u))
})

test('sale, renewal, customer permissions and remaining capacity use independent values', async ({ request,page }) => {
  const owner = await login(request,2)
  const other = await login(request,1)
  await signIn(request,page)
  await ready(page)
  const sale = byId(page,2).getByTestId('plan-show')
  const renew = byId(page,2).getByTestId('plan-renew')
  async function check(show: boolean, renewal: boolean) {
    await expect(sale).toHaveAttribute('aria-checked', String(show))
    await expect(renew).toHaveAttribute('aria-checked', String(renewal))
    const list = await json(request, owner, 'user/plan/fetch')
    const entry = list.find((plan: {id:number}) => plan.id === 2)
    if (show) expect(entry.capacity_limit).toBe(3)
    else expect(entry).toBeUndefined()
    for (const token of [owner, other]) {
      const result = await request.get('/api/v1/user/plan/fetch?id=2', {
        headers:{authorization:token, accept:'application/json'}, maxRedirects:0,
      })
      expect(result.status()).toBe(show || (renewal && token === owner) ? 200 : 500)
    }
  }
  await check(true,true)
  for (const [key,show,renewal] of [
    ['show',false,true], ['renew',false,false], ['show',true,false], ['renew',true,true],
  ] as const) {
    const payload = await change(page,'plan/update', () => (key === 'show' ? sale : renew).click())
    expect(payload).toEqual({id:2,[key]:Number(key === 'show' ? show : renewal)})
    await check(show,renewal)
  }
  await page.route('**/plan/update', route => route.fulfill({status:500,json:{message:'failure'}}), {times:1})
  await change(page, 'plan/update', () => sale.click(), 500)
  await expect(page.getByRole('alert')).toBeVisible()
  await check(true,true)
})

test('drag, keyboard sorting, rejected sort and lost response reconcile without retry', async ({request,page}) => {
  await signIn(request,page)
  await ready(page)
  const order = async () => rows(page).evaluateAll(list => list.map(el => Number(el.getAttribute('data-row-key'))))
  const handle = (id:number) => byId(page,id).getByTestId('plan-sort')
  const move = async (id:number, dir:'up'|'down') => {
    await handle(id).press('Enter')
    await button(page,'plan-' + dir).press('Enter')
  }
  const payload = await change(page,'plan/sort', () => handle(1).dragTo(byId(page,3).locator('td').first()))
  expect(payload).toEqual({plan_ids:[2,3,1]})
  await page.reload()
  await expect.poll(order).toEqual([2,3,1])
  await page.route('**/plan/sort', route => route.fulfill({status:500,json:{message:'sort failed'}}), {times:1})
  await change(page,'plan/sort', () => move(1,'up'), 500)
  await expect(page.getByRole('alert')).toBeVisible()
  expect(await order()).toEqual([2,3,1])
  let attempts = 0
  await page.route('**/plan/sort', async route => {
    attempts++
    await route.fetch({maxRedirects:0})
    await route.abort()
  })
  const read = page.waitForResponse(r => r.url().endsWith('/test-admin/plan/fetch'))
  await move(1,'up')
  await read
  await expect(button(page,'plan-add')).toBeEnabled()
  expect(attempts).toBe(1)
  expect(await order()).toEqual([2,1,3])
  await page.unroute('**/plan/sort')
  await change(page,'plan/sort', () => move(1,'up'))
  await expect.poll(order).toEqual([1,2,3])
  await page.reload()
  await expect.poll(order).toEqual([1,2,3])
})

test('a confirmed save followed by a failed read blocks stale writes until refresh', async ({ request,page }) => {
  await signIn(request,page)
  await ready(page)
  await page.route('**/test-admin/plan/fetch', route => route.abort(), {times:1})
  let writes = 0
  page.on('request', r => { if (r.method() === 'POST') writes++ })
  await menu(page,byId(page,1),'edit')
  await button(page,'plan-save').click()
  await expect(button(page,'plan-refresh')).toBeVisible()
  await expect(button(page,'plan-drawer')).toHaveCount(0)
  await expect(button(page,'plan-add')).toBeDisabled()
  await button(page,'plan-refresh').click()
  await expect(button(page,'plan-add')).toBeEnabled()
  expect(writes).toBe(1)
})

test('rejects leaving an edited draft, closes it on session expiry and never resubmits', async ({request,page}) => {
  await signIn(request,page)
  await ready(page)
  await page.goto(preview + '?tab=1')
  await button(page,'plan-add').click()
  await field(page,'name').fill('Draft')
  const prompt = page.waitForEvent('dialog')
  const leave = page.goto('/test-admin?ui=preview#/order')
  await (await prompt).dismiss()
  await leave
  await expect(page).toHaveURL(/#\/plan\?tab=1$/)
  await expect(field(page,'name')).toHaveValue('Draft')
  await field(page,'transfer_enable').fill('1')
  await field(page,'group_id').selectOption('1')
  let writes = 0
  await page.route('**/plan/save', route => {
    writes++
    return route.fulfill({ status:403,json:{message:'session expired'} })
  })
  await button(page,'plan-save').click()
  await expect(button(page,'plan-drawer')).toHaveCount(0)
  await expect(button(page,'plan-add')).toHaveCount(0)
  expect(writes).toBe(1)
})

test('a lost create reply reconciles the committed row, including when the first re-read fails', async ({ request, page }) => {
  await signIn(request,page)
  await ready(page)
  const recovered = []
  for (const failedRead of [false,true]) {
    const name = failedRead ? 'P2 Recovery' : 'P2 Lost'
    let writes = 0
    await page.route('**/plan/save', async route => {
      writes++
      const result = await route.fetch({maxRedirects:0})
      expect(result.status()).toBe(200)
      await route.abort()
    })
    await button(page,'plan-add').click()
    await field(page,'name').fill(name)
    await field(page,'group_id').selectOption('1')
    await field(page,'transfer_enable').fill('12')
    if (failedRead) await page.route('**/test-admin/plan/fetch', route => route.abort(), {times:1})
    await button(page,'plan-save').click()
    if (failedRead) {
      await expect(button(page,'plan-refresh')).toBeEnabled()
      await expect(field(page,'name')).toHaveValue(name)
      await expect(field(page,'name')).toBeDisabled()
      await expect(field(page,'group_id')).toBeDisabled()
      await expect(field(page,'content')).toBeDisabled()
      await expect(button(page,'group-add')).toBeDisabled()
      await expect(button(page,'plan-save')).toBeDisabled()
      await button(page,'plan-refresh').click()
    }
    await expect(button(page,'plan-drawer')).toHaveCount(0)
    await expect(page.getByRole('alert')).toContainText('matching new plan')
    const row = rows(page).filter({hasText:name})
    await expect(row).toHaveCount(1)
    expect(writes).toBe(1)
    recovered.push({ id:Number(await row.getAttribute('data-row-key')), name, failedRead, writes })
    await page.unroute('**/plan/save')
    await menu(page,row,'delete',true)
    await change(page,'plan/drop', () => button(page,'confirm-accept').click())
    await expect(rows(page)).toHaveCount(3)
  }
  writeFileSync('test-results/plan-recovery.json', JSON.stringify(recovered, null, 2) + '\n')
})
