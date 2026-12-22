import { expect,test } from '@playwright/test'
import { fillAccount, preview } from './customer'
import { isolate, login, origin, state } from './session'
import { api } from './admin'

// Use a new customer at the end so administrative counts stay deterministic.
// No checkout or external services. Compose discards the customer and pending order.
test.beforeEach(isolate)
test('register without a verification requirement, then submit a pending top-up',async ({page,request}) => {
  await state(request)
  const email = 'reader@example.test'
  await page.goto(preview+'register')
  await fillAccount(page,'register',email)
  await page.getByTestId('register-submit').click()
  await expect(page.getByTestId('login-submit')).toBeEnabled()
  await page.getByTestId('login-email').fill(email)
  await page.getByTestId('login-password').fill(process.env.E2E_PASSWORD!)
  await page.getByTestId('login-submit').click()
  await expect(page.getByTestId('dashboard-purchase')).toBeVisible()
  await page.locator('#sidebar a[href="#/profile"]').click()
  const admin = await login(request,0)
  const card = 'TEST-REDEEM'
  await api(request,admin,'test-admin/giftcard/generate',{
    name:'Trial',code:card,type:1,value:425,limit_use:2,started_at:1600000000,ended_at:2000000000,
  })
  for (const role of ['status','alert']) {
    await page.getByTestId('profile-giftcard').fill(card)
    await page.getByTestId('profile-redeem').click()
    await page.getByTestId('profile-confirm').click()
    await expect(page.getByTestId('profile-message')).toHaveAttribute('role',role)
    await expect(page.getByTestId('profile-balance')).toContainText('4.25')
  }
  await page.getByTestId('profile-giftcard').fill('')
  await page.getByTestId('profile-deposit').click()
  await page.getByTestId('profile-amount').fill('12.34')
  let trade = ''
  await page.route('**/user/order/save',async route => {
    const result = await route.fetch({maxRedirects:0})
    trade = (await result.json()).data
    await route.fulfill({response:result})
  })
  const saved = page.waitForResponse(r => r.url() === origin+'/api/v1/user/order/save')
  await page.getByTestId('profile-confirm').click()
  const response = await saved
  expect(response.request().postDataJSON()).toEqual({plan_id:0, period:'deposit',deposit_amount:1234})
  expect(response.status()).toBe(200)
  expect(trade).toMatch(/^\d+$/)
  await expect(page).toHaveURL(origin+preview+'order/'+trade)
  await expect(page.locator('#page-header')).toBeVisible()
  await expect(page.getByTestId('user-order-detail')).toBeVisible()
  await expect(page.getByTestId('user-order-detail')).toContainText('12.34')
  await page.reload()
  await expect(page.getByTestId('order-status')).toHaveAttribute('data-status','0')
  await expect(page.getByTestId('order-amount')).toContainText('12.34')
  await page.goto(preview+'profile')
  await expect(page.getByTestId('profile-balance')).toContainText('4.25')
})
