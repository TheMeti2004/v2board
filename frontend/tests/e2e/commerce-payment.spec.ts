import { expect,test,type Page,type Route } from '@playwright/test'
import { customer,preview,respond } from './customer'
import { isolate,origin } from './session'

test.beforeEach(isolate)

const plan = {id:2,name:'Premium',transfer_enable:100}
const invoice = {
  trade_no:'TRIAL-1', plan_id:2, period:'month_price', type:1, plan, status:0, balance_amount:300,
  total_amount:700, created_at:1700000000, updated_at:1700000000,
}
const detail = preview+'order/'+invoice.trade_no
const method = {name:'QR Demo',id:1,payment:'Example',handling_fee_percent:'2.50',handling_fee_fixed:50}
const checkout = '**/user/order/checkout*'
const statusOf = (page:Page) => page.getByTestId('order-status')
const pay = (page:Page) => page.getByTestId('order-checkout')
async function doubleClick(page:Page) {
  await expect(pay(page)).toBeEnabled()
  await pay(page).evaluate((b:HTMLButtonElement) => { b.click(); b.click() })
}
async function gateway(page:Page, respondTo:(route:Route)=>Promise<void>, amount=700) {
  const state = {status:0, reads:0, checks:0, writes:0}
  await respond(page,'user/order/getPaymentMethod',[method,{...method,id:2,name:'Card Demo',payment:'StripeCredit'}])
  await page.route('**/user/order/detail?trade_no=TRIAL-1',route => {
    state.reads++
    // The last failed method charged a different fee from the newly selected QR method.
    return route.fulfill({json:{data:{...invoice,payment_id:2,handling_amount:20,status:state.status,total_amount:amount,balance_amount:1000-amount}}})
  })
  await page.route('**/user/order/check?trade_no=TRIAL-1',route => {
    state.checks++
    return route.fulfill({json:{data:state.status}})
  })
  await page.route(checkout,route => {
    state.writes++
    expect(route.request().url()).toBe(origin+'/api/v1/user/order/checkout?ui=preview')
    expect(route.request().postDataJSON().trade_no).toBe(invoice.trade_no)
    return respondTo(route)
  })
  await page.goto(detail)
  await expect(statusOf(page)).toHaveAttribute('data-status','0')
  return state
}

test('wallet covers the invoice, status still comes from the server and polling ends',async ({page,request}) => {
  await page.clock.install()
  await customer(request,page)
  const state = await gateway(page,route => {
    state.status = 1
    return route.fulfill({json:{type:-1,data:true}})
  },0)
  await expect(page.getByTestId('order-method-1')).toHaveCount(0)
  await doubleClick(page)
  await expect(statusOf(page)).toHaveAttribute('data-status','1')
  state.status = 3
  await expect(statusOf(page)).toHaveAttribute('data-status','3',{timeout:8500})
  const checks = state.checks
  await page.clock.fastForward(8000)
  expect(state.checks).toBe(checks)
  expect(state.writes).toBe(1)
})

test('QR checkout uses the outstanding balance, stops checking on exit and never replays',async ({page,request}) => {
  await page.clock.install()
  await customer(request,page)
  const state = await gateway(page,route => route.fulfill({json:{type:0,data:'TEST-GATEWAY-QR'}}))
  await page.getByTestId('order-method-1').click()
  await expect(page.getByTestId('order-fee')).toContainText('0.68')
  await expect(page.getByTestId('order-amount')).toContainText('7.68')
  await page.screenshot({path:'test-results/P6-payment.png'})
  await doubleClick(page)
  await expect(page.getByTestId('order-qr')).toBeVisible()
  await expect(page.getByTestId('order-amount')).toContainText('7.68')
  await page.screenshot({path:'test-results/P6-qr.png'})
  await expect.poll(() => state.checks,{timeout:8500}).toBeGreaterThan(0)
  await page.goto(preview+'dashboard')
  await expect(page.getByTestId('dashboard-usage')).toBeVisible()
  const checks = state.checks
  await page.clock.fastForward(8000)
  expect(state.checks).toBe(checks)
  expect(state.writes).toBe(1)
})

test('redirect via simulated PaytaroQR returns to the same order and ignores the success hint',async ({page,request}) => {
  await customer(request,page)
  await page.route('**/paytaro-qr/pay.php?uuid=demo',route =>
    route.fulfill({contentType:'text/html',body:'<a href="'+detail+'?success=1">Return to order</a>'}))
  const state = await gateway(page,route => route.fulfill({json:{type:1,data:origin+'/paytaro-qr/pay.php?uuid=demo'}}))
  await page.getByTestId('order-method-1').click()
  await pay(page).click()
  await page.getByRole('link',{name:'Return to order'}).click()
  await expect(statusOf(page)).toHaveAttribute('data-status','0')
  state.status = 3
  await page.reload()
  await expect(statusOf(page)).toHaveAttribute('data-status','3')
  expect(state.reads).toBeGreaterThanOrEqual(3)
  expect(state.writes).toBe(1)
})

for (const code of ['card_declined', 'payment_unknown'] as const) {
  test('P11.2 Persian checkout handles ' + code + ' independently of the message', async ({ page, request }) => {
    await page.context().addCookies([{ url: origin, name: 'i18n', value: 'fa-IR' }])
    await customer(request, page)
    const state = await gateway(page, route => {
      expect(route.request().headers()['content-language']).toBe('fa-IR')
      return route.fulfill({
        status: 500, headers: { 'X-V2Board-Error': code },
        // The same text in both cases must lead to two different actions.
        json: { message: 'پیام آزمایشی درگاه' },
      })
    })
    await page.getByTestId('order-method-1').click()
    await doubleClick(page)
    await expect.poll(() => state.reads).toBeGreaterThan(1)
    await expect(statusOf(page)).toHaveAttribute('data-status', '0')
    if (code === 'card_declined') {
      await expect(page.getByText('پرداخت ناموفق بود.')).toBeVisible()
      await expect(pay(page)).toBeEnabled()
    } else {
      await expect(page.getByText(/نتیجهٔ پرداخت مشخص نیست/)).toBeVisible()
      await page.reload()
      await expect(page.getByTestId('order-check')).toBeVisible()
      await expect(pay(page)).toBeDisabled()
    }
    expect(state.writes).toBe(1)
  })
}

test('lost checkout response triggers a read and blocks a second payment after refresh',async ({page,request}) => {
  await customer(request,page)
  const state = await gateway(page,route => route.abort())
  await page.getByTestId('order-method-1').click()
  await doubleClick(page)
  await expect.poll(() => state.reads).toBeGreaterThan(1)
  await page.reload()
  await expect(page.getByTestId('order-check')).toBeVisible()
  await expect(pay(page)).not.toBeEnabled()
  state.status = 3
  await page.getByTestId('order-check').click()
  await expect(statusOf(page)).toHaveAttribute('data-status','3')
  expect(state.writes).toBe(1)
})

for (const accepted of [true,false]) {
  test('simulated Stripe token, gateway result '+accepted+' and independent final status',async ({page,request}) => {
    await customer(request,page)
    await page.addInitScript(() => {
      Object.assign(window,{Stripe:() => ({
        elements:() => ({create:() => ({
          on(_event:string,callback:(event:{complete:boolean})=>void) { callback({complete:true}) },
          mount(node:HTMLElement) { node.textContent='Simulated card' },
          destroy() {},
        })}),
        createToken:async () => ({token:{id:'test-reference'}}),
      })})
    })
    await respond(page,'user/comm/getStripePublicKey','test-public')
    const state = await gateway(page,route => {
      expect(route.request().postDataJSON()).toEqual({trade_no:'TRIAL-1',method:2,token:'test-reference'})
      return route.fulfill({json:{type:2,data:accepted}})
    })
    await page.getByTestId('order-method-2').click()
    await expect(page.getByTestId('order-stripe')).toContainText('Simulated card')
    await doubleClick(page)
    await expect.poll(() => state.writes).toBe(1)
    await expect(statusOf(page)).toHaveAttribute('data-status','0')
    state.status = accepted ? 3 : 2
    await page.reload()
    await expect(statusOf(page)).toHaveAttribute('data-status',String(state.status))
    expect(state.writes).toBe(1)
  })
}

test('order list handles a pending deposit, cancelled order and paid invoice, with one cancellation',async ({page,request}) => {
  await customer(request,page)
  let cancelled = 0
  await page.route('**/user/order/fetch',route => route.fulfill({json:{data:[
    {...invoice,trade_no:'TOP-1',plan_id:0,period:'deposit',type:9,plan:null,status:cancelled?2:0},
    {...invoice,status:3},{...invoice,trade_no:'OLD-1',status:2},
  ]}}))
  await page.route('**/user/order/cancel',route => {
    expect(route.request().postDataJSON()).toEqual({trade_no:'TOP-1'})
    cancelled++
    return route.abort()
  })
  await page.goto(preview+'order')
  await expect(page.getByTestId('order-view')).toHaveCount(3)
  await page.getByTestId('order-cancel').first().click()
  await page.getByTestId('order-cancel-confirm').evaluate((b:HTMLButtonElement) => { b.click(); b.click() })
  await expect(page.getByTestId('order-cancel').first()).toBeDisabled()
  await page.reload()
  await expect(page.getByTestId('order-cancel').first()).toBeDisabled()
  await page.setViewportSize({width:390,height:844})
  await expect(page.getByTestId('order-view')).toHaveCount(3)
  await page.screenshot({path:'test-results/P6-orders-mobile.png',animations:'disabled'})
  expect(cancelled).toBe(1)
})
