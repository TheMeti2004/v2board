import { expect,test } from '@playwright/test'
import { capture, customer, preview, respond } from './customer'
import { isolate, origin } from './session'

test.beforeEach(isolate)

test('a cleared currency keeps settings available and the RTL binding dialog can be cancelled',async ({page,request}) => {
  await customer(request,page)
  await page.context().addCookies([{url:origin,name:'i18n',value:'fa-IR'}])
  await page.setViewportSize({width:390,height:844})
  const writes:string[] = []
  page.on('request',req => {
    if (req.method() !== 'GET' || /resetSecurity|unbindTelegram/.test(req.url())) writes.push(req.method())
  })
  await respond(page,'user/comm/config',{currency:null,is_telegram:1})
  await respond(page,'user/info',{email:'reader@example.test',telegram_id:null,balance:0})
  await respond(page,'user/telegram/getBotInfo',{username:'test_bot'})
  await respond(page,'user/getSubscribe',{subscribe_url:origin+'/test-subscription'})
  await page.goto(preview+'profile')
  await expect(page.getByTestId('profile-balance')).toHaveText('0.00')
  await expect(page.getByTestId('profile-remind_traffic')).toBeEnabled()
  await page.getByTestId('profile-bind').click()
  await expect(page.getByTestId('profile-copy')).toBeVisible()
  await capture(page,'profile-bind')
  await page.getByTestId('profile-cancel').click()
  await expect(page.getByTestId('profile-dialog')).toBeHidden()
  expect(writes).toEqual([])
})

test('profile switches persist in the test database, dirty forms can stay, invalid gift and password fail',async ({page,request}) => {
  await customer(request,page)
  await page.goto(preview+'profile')
  const id = (name:string) => page.getByTestId('profile-'+name)
  const toggle = id('remind_expire')
  await expect(toggle).toBeEnabled()
  const original = await toggle.getAttribute('aria-checked')
  await toggle.click()
  await id('cancel').click()
  await expect(toggle).toHaveAttribute('aria-checked',original!)
  for (const value of [original==='true'?'false':'true',original!]) {
    await toggle.click()
    await id('confirm').click()
    await expect(toggle).toHaveAttribute('aria-checked',value)
    await page.reload()
    await expect(toggle).toHaveAttribute('aria-checked',value)
  }
  await id('giftcard').fill('EXPIRED-SAMPLE')
  page.once('dialog',dialog => dialog.dismiss())
  await page.locator('#sidebar a[href="#/node"]').click()
  await expect(page).toHaveURL(origin+preview+'profile')
  await expect(id('giftcard')).toHaveValue('EXPIRED-SAMPLE')
  await id('redeem').click()
  await id('confirm').click()
  await expect(id('message')).toHaveAttribute('role','alert')
  await id('giftcard').fill('')
  await id('old-password').fill('wrong-test-entry')
  for (const field of ['new-password','repeat-password']) await id(field).fill(process.env.E2E_PASSWORD!)
  await id('save').click()
  await id('confirm').click()
  await expect(id('message')).toHaveAttribute('role','alert')
})

test('reset and unlink require confirmation on every visit and never replay on reload',async ({page,request}) => {
  await customer(request,page)
  const id = (name:string) => page.getByTestId('profile-'+name)
  await respond(page,'user/comm/config',{currency:'EUR',is_telegram:1})
  await respond(page,'user/info',{email:'reader@example.test',telegram_id:1234,balance:1234})
  const calls:string[] = []
  for (const name of ['resetSecurity','unbindTelegram']) {
    await page.route('**/user/'+name,route => {
      calls.push(name)
      return route.fulfill({json:{data:name==='resetSecurity'?origin+'/sample':true}})
    })
  }
  await page.goto(preview+'profile')
  await expect(id('balance')).toContainText('12.34')
  await page.reload()
  for (const action of ['reset','unbind']) {
    await id(action).click()
    await id('cancel').click()
  }
  expect(calls).toEqual([])
  for (const action of ['reset','unbind']) {
    await id(action).click()
    if (action === 'reset') await capture(page,'profile-reset')
    await id('confirm').click()
    await expect(id('message')).toHaveAttribute('role','status')
    await page.reload()
    await expect(id(action)).toBeEnabled()
  }
  expect(calls).toEqual(['resetSecurity','unbindTelegram'])
})

test('an uncertain top-up locks until order history resolves, never resubmits',async ({page,request}) => {
  await customer(request,page)
  let attempts = 0
  await page.route('**/user/order/save',route => { attempts++; return route.abort() })
  await respond(page,'user/order/fetch',[{status:0}])
  await page.goto(preview+'profile')
  await page.getByTestId('profile-deposit').click()
  await page.getByTestId('profile-amount').fill('0.001')
  await page.getByTestId('profile-confirm').click()
  await expect(page.getByTestId('profile-amount')).toHaveAttribute('aria-invalid','true')
  await page.getByTestId('profile-amount').fill('12.34')
  await page.getByTestId('profile-confirm').click()
  await expect(page.getByTestId('profile-orders')).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('profile-orders')).toBeVisible()
  await expect(page.getByTestId('profile-deposit')).toBeDisabled()
  await respond(page,'user/order/fetch',[{status:2}])
  await page.reload()
  await expect(page.getByTestId('profile-deposit')).toBeEnabled()
  expect(attempts).toBe(1)
})
