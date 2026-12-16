import { test,expect } from '@playwright/test'
import { api,path,saved } from './admin'
import { customer,preview } from './customer'
import { isolate,origin,signIn } from './session'

// These cases add records after the read-only layout and admin count assertions.
test.beforeEach(isolate)

test('a committed order with a dropped response is found once and cancelled once',async ({page,request}) => {
  const token = await customer(request,page,4)
  const {plan_id,balance} = await api(request,token,'user/info')
  const history = () => api(request,token,'user/order/fetch')
  const before = await history()
  let saves = 0
  let trade = ''
  await page.route('**/user/order/save',async route => {
    saves++
    const result = await route.fetch({maxRedirects:0})
    expect(result.status()).toBe(200)
    trade = (await result.json()).data
    return route.abort()
  })
  await page.goto(preview+'plan')
  await page.getByTestId('plan-'+plan_id).getByRole('link').click()
  await page.getByTestId('plan-submit').evaluate((b:HTMLButtonElement) => {b.click(); b.click()})
  await expect(page.getByTestId('order-status')).toHaveAttribute('data-status','0')
  await expect(page).toHaveURL(origin+preview+'order/'+trade)
  expect((await history()).length).toBe(before.length+1)
  await page.reload()
  await page.getByTestId('order-cancel').click()
  await page.getByTestId('order-cancel-confirm').click()
  await expect(page.getByTestId('order-status')).toHaveAttribute('data-status','2')
  await api(request,token,'user/order/cancel',{trade_no:trade},500)
  expect((await api(request,token,'user/info')).balance).toBe(balance)
  expect((await history()).length).toBe(before.length+1)
  expect(saves).toBe(1)
})

test('customer and staff use separate sessions to open, answer, retry and close a ticket',async ({page,browser,request}) => {
  test.setTimeout(60000)
  const token = await customer(request,page,4)
  const context = await browser.newContext({baseURL:origin,serviceWorkers:'block'})
  try {
    const staff = await context.newPage()
    await isolate({page:staff})
    await signIn(request,staff)
    const subject = 'Demo support question'
    const question = 'راهنمایی برای تمدید اشتراک'
    let saves = 0, replies = 0
    page.on('request',req => {
      if (req.url().endsWith('/user/ticket/save')) saves++
      if (req.url().endsWith('/user/ticket/reply')) replies++
    })
    await page.goto(preview+'ticket')
    await page.getByTestId('ticket-new').click()
    await page.getByTestId('ticket-subject').fill(subject)
    await page.getByTestId('ticket-level').selectOption('2')
    await page.getByTestId('ticket-body').fill(question)
    await page.getByTestId('ticket-submit').evaluate((b:HTMLButtonElement) => {b.click(); b.click()})
    await expect(page.getByTestId('user-tickets')).toContainText(subject)
    expect(saves).toBe(1)
    const records = await api(request,token,'user/ticket/fetch')
    expect(records).toHaveLength(1)
    const [{id,level}] = records
    expect(level).toBe(2)
    await api(request,token,'user/ticket/save',{subject,level:1,message:question},500)
    await page.getByTestId('ticket-view').first().click()
    await expect(page.getByTestId('thread-message')).toContainText(question)
    await staff.goto(path('ticket'))
    await expect(staff.getByTestId('ticket-list')).toContainText(subject)
    await staff.goto(path('ticket/'+id))
    await expect(staff.getByTestId('ticket-message')).toContainText(question)
    await staff.getByTestId('ticket-reply').fill('پاسخ پشتیبانی\nSecond line')
    await saved(staff,'ticket/reply','ticket-send')
    await page.reload()
    await expect(page.getByTestId('thread-message').last()).toContainText('Second line')
    const draft = 'سپاس از راهنمایی شما '.repeat(16)+'\nپایان پیام'
    await page.setViewportSize({width:390,height:844})
    await page.keyboard.press('Tab')
    await expect(page.getByTestId('thread-back')).toBeFocused()
    await expect(page.getByTestId('thread-back')).toHaveCSS('outline-style','solid')
    await expect(page.getByTestId('thread-back')).toHaveCSS('font-size','18px')
    await page.getByTestId('thread-reply').fill(draft)
    await page.route('**/user/ticket/reply',route=>route.fulfill({status:422,json:{message:'Try again'}}),{times:1})
    await page.getByTestId('thread-send').click()
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(page.getByTestId('thread-reply')).toHaveValue(draft)
    await expect(page.getByTestId('thread-send')).toBeEnabled()
    await page.getByTestId('thread-send').evaluate((b:HTMLButtonElement) => {b.click();b.click()})
    await expect(page.getByTestId('thread-message')).toHaveCount(3)
    await expect(page.getByTestId('thread-message').last()).toContainText('پایان پیام')
    expect(replies).toBe(2)
    await page.screenshot({path:'test-results/P6-reply.png'})
    await staff.reload()
    await expect(staff.getByTestId('ticket-message').last()).toContainText('پایان پیام')
    await page.getByTestId('thread-back').click()
    await page.getByTestId('ticket-close').first().click()
    await page.getByTestId('ticket-close-confirm').click()
    await expect(page.getByTestId('ticket-close').first()).toBeDisabled()
    await page.getByTestId('ticket-view').first().click()
    await expect(page.getByTestId('user-ticket-thread')).toBeVisible()
    await expect(page.getByTestId('thread-closed')).toBeVisible()
    await expect(page.getByTestId('thread-send')).toHaveCount(0)
    await api(request,token,'user/ticket/reply',{id,message:'after close'},500)
  } finally { await context.close() }
})
