import { expect, test } from '@playwright/test'
import { isolate, signIn, state } from './session'
import { api, btn, path, response, saved } from './admin'

test.beforeEach(isolate)

test('dashboard reads queue status through the authenticated panel API', async ({page,request}) => {
  await signIn(request,page)
  const unexpected:string[] = []
  page.on('request',req=>{
    if (new URL(req.url()).pathname.startsWith('/monitor/')) unexpected.push('Horizon')
  })
  const pending = response(page,'system/getQueueStats')
  await page.goto(path('dashboard'))
  const result = await pending
  expect(result.status()).toBe(200)
  expect(typeof (await result.json()).data.status).toBe('boolean')
  await expect(btn(page,'dashboard-commission')).toBeVisible()
  expect(unexpected).toEqual([])
})

test('payment schemas stay independent, fees and order survive reload', async ({page,request}) => {
  await state(request)
  const token = await signIn(request,page)
  const list = () => api(request,token,'test-admin/payment/fetch')
  // Only form definitions are mocked. All writes go to the isolated test database.
  await page.route('**/payment/getPaymentMethods', r => r.fulfill({ json:{data:['EPay','BTCPay']} }))
  await page.route('**/payment/getPaymentForm', r => {
    const {payment,id} = r.request().postDataJSON()
    const field = payment === 'EPay' ? 'merchant' : 'api_key'
    return r.fulfill({ json:{ data:{ [field]:{ type:'input',label:field,value:id?'fixture-only':'' } } } })
  })
  await page.goto(path('config/payment'))
  const field = (name:string) => btn(page, 'payment-' + name)
  for (const name of ['One','Two']) {
    await field('add').click()
    await field('name').fill(name)
    await field('handling_fee_fixed').fill('۱٫۲۵')
    await field('handling_fee_percent').fill('2.5')
    await field('config.merchant').fill('discard this')
    await field('payment').selectOption('BTCPay')
    await expect(field('config.merchant')).toHaveCount(0)
    await field('config.api_key').fill('fixture-only')
    await page.screenshot({path:'test-results/P4-payment-form.png',animations:'disabled'})
    const body = await saved(page,'payment/save','payment-save')
    expect(body).toMatchObject({ name, payment:'BTCPay', handling_fee_fixed:125,handling_fee_percent:2.5 })
    expect(body.config).toEqual({ api_key:'fixture-only' })
    await expect(field('dialog')).toHaveCount(0)
  }
  await expect(field('sort')).toHaveCount(2)
  const [first,second] = await list()
  expect(first.handling_fee_fixed).toBe(125)
  await field('sort').first().click()
  expect(await saved(page,'payment/sort','payment-down')).toEqual({ids:[second.id,first.id]})
  await expect(page.locator('tbody tr').first()).toContainText(second.name)
  await page.reload()
  await expect(page.locator('tbody tr').first()).toContainText(second.name)
  await field('edit').first().click()
  await expect(field('handling_fee_fixed')).toHaveValue('1.25')
  await expect(field('config.api_key')).toHaveValue('')
  await field('name').fill('Saved')
  const edit = await saved(page,'payment/save','payment-save')
  expect(edit.config).toEqual({api_key:'fixture-only'})
  await expect(field('dialog')).toHaveCount(0)
  const toggle = response(page,'payment/show')
  await field('show').first().click()
  expect((await toggle).status()).toBe(200)
  expect((await list())[0].enable).toBe(1)
  for (let n=2; n>0; n--) {
    await field('delete').first().click()
    await saved(page,'payment/drop','confirm-accept')
    await expect(field('delete')).toHaveCount(n-1)
  }
})

test('queue handles a failing section, recovery and stops polling after navigation',async ({page, request})=>{
  await signIn(request,page)
  await page.clock.install()
  let stats = 0, workload = 0
  await page.route('**/system/getQueueStats',r=>{
    stats++
    if (stats === 1) return r.fulfill({status:500,json:{}})
    return r.fulfill({json:{data:{status:stats===2,jobsPerMinute:4,recentJobs:18,failedJobs:0}}})
  })
  await page.route('**/system/getQueueWorkload',r=>{
    workload++
    return r.fulfill({json:{data:[
      {name:'default',processes:1,length:3,wait:2},
      {name:'demo',processes:2,length:1,wait:4},
    ]}})
  })
  await page.goto(path('queue'))
  await expect(btn(page,'queue-table')).toContainText('demo')
  await expect(btn(page,'queue-table')).not.toContainText('default')
  await btn(page,'queue-stats-retry').click()
  const status=btn(page,'queue-status')
  await expect(status).toBeVisible()
  const running=await status.innerText()
  await page.screenshot({path:'test-results/P4-queue-active.png',animations:'disabled'})
  await page.clock.fastForward(3100)
  await expect(status).not.toHaveText(running)
  await expect.poll(()=>workload).toBeGreaterThan(1)
  await page.locator('#sidebar a[href="#/plan"]').click()
  await expect(btn(page,'exit-preview')).toBeVisible()
  const stop = [stats,workload]
  await page.clock.fastForward(10000)
  expect([stats,workload]).toEqual(stop)
})

test('routing preserves line boundaries and clears fields hidden by a change of action',async ({page,request})=>{
  const token=await signIn(request,page)
  await page.goto(path('server/route'))
  const edit=(key:string)=>btn(page,'route-'+key)
  await edit('add').click()
  await edit('remarks').fill('مسیر آزمایشی')
  await edit('action').selectOption('block')
  await edit('match').fill('one.example.test,two.example.test\nthree.example.test')
  const data=await saved(page,'server/route/save','route-save')
  expect(data.match).toEqual(['one.example.test,two.example.test','three.example.test'])
  await edit('edit').click()
  await expect(edit('match')).toHaveValue(data.match.join('\n'))
  await edit('action').selectOption('block_port')
  await edit('match').fill('99999')
  await edit('save').click()
  await expect(edit('dialog')).toBeVisible()
  await edit('action').selectOption('dns')
  await edit('action-value').fill('192.0.2.1')
  await edit('action').selectOption('default_out')
  await expect(edit('match')).toHaveCount(0)
  await edit('action-value').fill('invalid')
  await edit('save').click()
  await expect(edit('dialog')).toBeVisible()
  await edit('action-value').fill('{"tag":"example"}')
  const changed=await saved(page,'server/route/save','route-save')
  expect(changed.match).toEqual([])
  expect((await api(request,token,'test-admin/server/route/fetch'))[0]).toMatchObject({match:[], action:'default_out'})
  await edit('delete').click()
  await saved(page,'server/route/drop','confirm-accept')
  await expect(edit('edit')).toHaveCount(0)
})
