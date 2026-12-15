import { expect,test } from '@playwright/test'
import { capture, customer, preview, respond } from './customer'
import { isolate, origin } from './session'

test.beforeEach(isolate)

const plan = {id:1,name:'Sample plan', renew:1, show:1, reset_price:325}
const subscription = { plan_id:1, plan, u:20, d:80, transfer_enable:100, expired_at:1812345678,
  device_limit:2, alive_ip:1, allow_new_period:1, reset_day:4, subscribe_url:origin+'/demo' }

test('dashboard distinguishes no service, expired and active accounts with pending orders',async ({page,request}) => {
  await customer(request,page)
  await respond(page,'user/getSubscribe',{plan_id:null})
  await page.goto(preview+'dashboard')
  await expect(page.getByTestId('dashboard-purchase')).toHaveAttribute('href','#/plan')
  await respond(page,'user/getSubscribe',{...subscription,expired_at:1700000000})
  await page.reload()
  await expect(page.getByTestId('dashboard-expiry').locator('.text-danger')).toBeVisible()
  await expect(page.getByTestId('dashboard-new-period')).toHaveCount(0)
  await capture(page,'expired')
  for (const sample of [{expired_at:null},{reset_day:null},{transfer_enable:100000,d:99979}]) {
    await respond(page,'user/getSubscribe',{...subscription,...sample})
    await page.reload()
    await expect(page.getByTestId('dashboard-usage')).toBeVisible()
    await expect(page.getByTestId('dashboard-new-period')).toHaveCount(0)
  }
  await respond(page,'user/getSubscribe',{...subscription,d:5})
  await respond(page,'user/getStat',[1,2,0])
  await respond(page,'user/notice/fetch',[{id:1,title:'Example announcement',content:'<p>New schedule</p>', created_at:1797283200}])
  await page.reload()
  await expect(page.getByTestId('dashboard-order').locator('a')).toHaveAttribute('href','#/order')
  await expect(page.getByTestId('dashboard-ticket').locator('a')).toHaveAttribute('href','#/ticket')
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow','25')
  await expect(page.getByTestId('dashboard-notice')).toBeVisible()
  await capture(page,'active')
  await page.getByTestId('dashboard-notice').click()
  await expect(page.getByRole('dialog')).toContainText('New schedule')
  await page.keyboard.press('Escape')
  await page.getByTestId('dashboard-quick').click()
  await page.getByTestId('dashboard-qr').click()
  await expect(page.locator('dialog svg')).toBeVisible()
})

test('dashboard never repeats a reset order on lost reply and separates early cycle changes',async ({page,request}) => {
  await customer(request,page)
  const writes:string[] = []
  await respond(page,'user/getSubscribe',subscription)
  await page.route('**/user/order/save',route => {
    expect(route.request().postDataJSON()).toEqual({period:'reset_price',plan_id:1})
    writes.push('order')
    return route.abort()
  })
  await page.route('**/user/newPeriod',route => {
    writes.push('period')
    return route.fulfill({json:{data:true}})
  })
  await page.goto(preview+'dashboard')
  await page.getByTestId('dashboard-new-period').click()
  await page.getByTestId('dashboard-cancel').click()
  await page.getByTestId('dashboard-reset').click()
  await page.getByTestId('dashboard-cancel').click()
  expect(writes).toEqual([])
  await page.getByTestId('dashboard-new-period').click()
  await expect(page.locator('dialog .fa-exclamation-circle')).toBeVisible()
  await capture(page,'period')
  await respond(page,'user/getSubscribe',{...subscription,u:0,d:0,expired_at:subscription.expired_at-30*86400})
  await page.getByTestId('dashboard-confirm').click()
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow','0')
  await respond(page,'user/getSubscribe',subscription)
  await page.reload()
  await page.getByTestId('dashboard-reset').click()
  await page.getByTestId('dashboard-confirm').click()
  await expect(page.getByTestId('dashboard-unknown')).toBeVisible()
  await expect(page.getByTestId('dashboard-reset')).toBeDisabled()
  await page.reload()
  await expect(page.getByTestId('dashboard-usage')).toBeVisible()
  expect(writes).toEqual(['period','order'])
})

test('long customer list, no subscription, charged bytes and month boundary in RTL',async ({page,request}) => {
  await customer(request,page)
  await page.context().addCookies([{url:origin,name:'i18n',value:'fa-IR'}])
  await respond(page,'user/getSubscribe',{plan_id:null})
  await respond(page,'user/server/fetch',[])
  await page.goto(preview+'node')
  const nodes = page.getByTestId('user-nodes')
  await expect(nodes.locator('.alert-link')).toHaveAttribute('href','#/plan')
  await capture(page,'nodes-no-plan')
  await respond(page,'user/getSubscribe',subscription)
  await respond(page,'user/server/fetch',Array.from({length:35},(_,i) => ({
    name:'Sample '+(i+1),is_online:i%2,tags:['مرجع','Test'],rate:'1.50',host:'never-show.invalid',
  })))
  await page.reload()
  await expect(nodes.locator('tbody tr')).toHaveCount(35)
  await expect(nodes).not.toContainText('never-show.invalid')
  await capture(page,'nodes')
  await page.setViewportSize({width:390,height:844})
  await nodes.locator('th button').first().focus()
  await expect(nodes.locator('[popover]').first()).toBeVisible()
  await capture(page,'nodes-mobile')
  await nodes.locator('tbody tr').last().scrollIntoViewIfNeeded()
  await expect(nodes.locator('tbody tr').last()).toContainText('Sample 35')
  const day = await page.evaluate(() => new Date(2026,11,1).getTime() / 1000)
  await respond(page,'user/stat/getTrafficLog',[
    {record_at:day,u:2**40,d:'1024',server_rate:'1.50'}, {record_at:day-1,u:3,d:0,server_rate:'0.50'},
    {record_at:day-1,u:10,d:20,server_rate:0},
  ])
  await page.goto(preview+'traffic')
  const report = page.getByTestId('user-traffic')
  const rows = report.locator('tbody tr')
  await expect(rows).toHaveCount(3)
  await expect(rows.first().locator('td')).toHaveText(['2026/12/01','1024.00 GB','1024.00 B','1.50 x','1536.00 GB'])
  await expect(rows.nth(1).locator('td')).toHaveText(['2026/11/30','3.00 B','0.00 B','0.50 x','1.00 B'])
  await expect(rows.last().locator('td').last()).toHaveText('0.00 B')
  await capture(page,'traffic-mobile')
  await page.setViewportSize({width:1440,height:900})
  await report.locator('button').first().focus()
  await expect(page.locator('#traffic-formula')).toBeVisible()
  await capture(page,'traffic')
})
