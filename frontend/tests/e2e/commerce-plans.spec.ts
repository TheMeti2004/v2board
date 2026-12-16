import { expect,test } from '@playwright/test'
import { customer,legacy,preview,respond } from './customer'
import { isolate,origin } from './session'

test.beforeEach(isolate)

const plan = {
  id:1, name:'Demo Basic', content:'30 GB', show:1, renew:1, capacity_limit:null,
  month_price:500, quarter_price:1200, onetime_price:0, transfer_enable:30,
}
const order = {
  trade_no:'PENDING-1', plan_id:1, period:'month_price', type:1, status:0, plan,
  total_amount:500, balance_amount:0, created_at:1700000000,
}

test('eligible plans, traffic prices, history and keyboard navigation',async ({page,request}) => {
  await customer(request,page)
  await respond(page,'user/plan/fetch',[plan,{...plan,id:2,show:0},
    {...plan,id:3,name:'Full',capacity_limit:0,onetime_price:null}])
  await respond(page,'user/plan/fetch?id=1',plan)
  await page.goto(legacy+'dashboard')
  await page.locator('#sidebar .nav-main-link').filter({has:page.locator('.si-bag')}).click()
  await expect(page).toHaveURL(origin+legacy+'plan')
  await expect(page.locator('.block-header.plan').first()).toBeVisible()
  await page.goto(preview+'plan')
  await expect(page.getByTestId('plan-2')).toHaveCount(0)
  await expect(page.getByTestId('plan-3').getByRole('button')).toBeDisabled()
  await page.getByTestId('plans-traffic').click()
  await expect(page.getByTestId('plan-3')).toHaveCount(0)
  const card = page.getByTestId('plan-1')
  await expect(card).toContainText('0.00')
  await card.getByRole('link').press('Enter')
  await expect(page.getByTestId('user-plan-detail')).toBeVisible()
  await expect(page).toHaveURL(origin+preview+'plan/1?period=onetime_price')
  await expect(page.getByTestId('period-onetime_price')).toBeChecked()
  await expect(page.getByTestId('plan-total')).toContainText('0.00')
  await page.screenshot({path:'test-results/P6-one-time.png',animations:'disabled'})
  await page.goBack()
  await expect(page.getByTestId('plans-traffic')).toHaveAttribute('aria-pressed','true')
  await page.getByTestId('plans-cycle').click()
  await expect(card).toContainText('5.00')
  await card.click({position:{x:50,y:35}})
  await expect(page.getByTestId('user-plan-detail')).toBeVisible()
  await page.goBack()
  await expect(page.getByTestId('user-plans')).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(origin+legacy+'plan')
  await expect(page.getByTestId('user-plans')).toHaveCount(0)
  await respond(page,'user/plan/fetch?id=1',{...plan,onetime_price:null})
  await page.goto(preview+'plan/1?period=onetime_price')
  await expect(page.getByTestId('plan-alternative')).toBeVisible()
  await expect(page.getByTestId('plan-submit')).toHaveCount(0)
})

test('renew a hidden plan, verify a discount and recover a lost save without replay',async ({page,request}) => {
  await customer(request,page)
  await respond(page,'user/plan/fetch?id=1',{...plan,show:0})
  let saved = 0
  const created = {...order,type:2,period:'quarter_price',total_amount:960,coupon_id:7,discount_amount:240}
  await page.route('**/user/order/fetch',route => route.fulfill({json:{data:saved?[created]:[]}}))
  await respond(page,'user/order/detail?trade_no=PENDING-1',created)
  await respond(page,'user/order/check?trade_no=PENDING-1',0)
  await page.route('**/user/coupon/check',route => {
    const {code,plan_id} = route.request().postDataJSON()
    expect(plan_id).toBe(1)
    return code === 'VIP' ? route.fulfill({json:{data:{id:7,name:'VIP',type:2,value:20,code,limit_period:null}}})
      : route.fulfill({status:500,json:{message:'Invalid coupon'}})
  })
  await page.route('**/user/order/save',route => {
    saved++
    expect(route.request().postDataJSON()).toEqual({plan_id:1,period:'quarter_price',coupon_code:'VIP'})
    return route.abort()
  })
  await page.goto(preview+'plan/1')
  await page.getByTestId('period-month_price').press('ArrowRight')
  await expect(page.getByTestId('period-quarter_price')).toBeChecked()
  await page.getByTestId('plan-coupon').fill('INVALID')
  await page.getByTestId('plan-apply').click()
  await expect(page.getByTestId('plan-coupon-error')).toBeVisible()
  await expect(page.getByTestId('plan-submit')).toBeDisabled()
  await page.getByTestId('plan-coupon').fill('VIP')
  await page.getByTestId('plan-apply').click()
  await expect(page.getByTestId('plan-total')).toContainText('9.60')
  await expect(page.getByTestId('plan-discount')).toHaveCSS('padding-top','16px')
  await expect(page.getByTestId('plan-discount')).toHaveCSS('padding-bottom','16px')
  await page.screenshot({path:'test-results/P6-discount.png'})
  await page.getByTestId('plan-submit').evaluate((button:HTMLButtonElement) => { button.click(); button.click() })
  await expect(page).toHaveURL(origin+preview+'order/PENDING-1')
  await expect(page.getByTestId('user-order-detail')).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('user-order-detail')).toBeVisible()
  expect(saved).toBe(1)
  await respond(page,'user/plan/fetch?id=1',{...plan,show:0,renew:0})
  await page.goto(preview+'plan/1')
  await expect(page.getByTestId('plan-alternative')).toBeVisible()
})

test('pending orders require confirmation, processing and uncertain orders block submission',async ({page,request}) => {
  await customer(request,page)
  let status = 1
  const writes:string[] = []
  await page.route('**/user/order/fetch',route => route.fulfill({json:{data:[{...order,status}]}}))
  await page.route('**/user/order/cancel',route => {
    expect(route.request().postDataJSON()).toEqual({trade_no:order.trade_no})
    writes.push('cancel')
    status = 2
    return route.fulfill({json:{data:true}})
  })
  await page.route('**/user/order/save',route => { writes.push('save'); return route.abort() })
  await page.goto(preview+'plan/1')
  await page.getByTestId('plan-submit').click()
  await expect(page.getByTestId('plan-orders')).toBeVisible()
  expect(writes).toEqual([])
  status = 0
  await page.reload()
  await page.getByTestId('plan-submit').click()
  await expect(page.getByTestId('plan-dialog')).toBeVisible()
  expect(writes).toEqual([])
  await page.getByTestId('plan-confirm').click()
  await expect(page.getByTestId('plan-recheck')).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('plan-submit')).toBeDisabled()
  await page.getByTestId('plan-recheck').click()
  await expect(page.getByTestId('plan-recheck')).toBeVisible()
  await expect(page.getByTestId('plan-submit')).toBeDisabled()
  expect(writes).toEqual(['cancel','save'])
})
