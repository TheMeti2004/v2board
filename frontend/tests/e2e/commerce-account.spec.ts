import { test,expect,type Page } from '@playwright/test'
import { customer,preview,respond } from './customer'
import { isolate } from './session'

test.beforeEach(isolate)

test('search, no results, language-specific article links and inactive embedded markup',async ({page,request}) => {
  await customer(request,page)
  const details:string[] = []
  await page.route('**/user/knowledge/fetch?*',route => {
    const params = new URL(route.request().url()).searchParams
    const language = params.get('language')
    expect(route.request().headers()['content-language']).toBe(language)
    const en = language==='en-US'
    const row = {id:en?1:2,title:en?'Quick start':'شروع کار',updated_at:1700000000}
    const body = en ? '## Basic guide\n\nRead this guide.' : '## راهنمای فارسی\n\nمتن آزمایشی'
    if (params.get('id')) {
      details.push(String(language))
      expect(params.get('id')).toBe(String(row.id))
      return route.fulfill({json:{data:{...row,language,body:body+'\n<script>bad()</script>'}}})
    }
    const empty = params.get('keyword')==='nothing'
    return route.fulfill({json:{data:empty?[]:{[en?'Guide':'راهنما']:[row]}}})
  })
  await page.goto(preview+'knowledge')
  await page.getByTestId('knowledge-open').click()
  const article = page.getByTestId('knowledge-article')
  await expect(article).toContainText('Basic guide')
  await expect(article.locator('script')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('knowledge-open')).toBeFocused()
  await page.getByTestId('knowledge-search').fill('nothing')
  await expect(page.getByTestId('user-knowledge')).toContainText('No data')
  await page.getByTestId('user-language').selectOption('fa-IR')
  await expect(page.getByTestId('knowledge-open')).toContainText('شروع کار')
  await page.goto(preview+'knowledge?id=1')
  await expect(page.getByTestId('knowledge-open')).toBeVisible()
  await expect(article).toHaveCount(0)
  await page.goto(preview+'knowledge?id=2')
  await expect(article).toContainText('راهنمای فارسی')
  await expect(article).toHaveAttribute('lang','fa-IR')
  await page.setViewportSize({width:390,height:844})
  await page.screenshot({path:'test-results/P6-article.png',animations:'disabled'})
  await page.getByTestId('knowledge-close').click()
  expect(details).toEqual(['en-US','fa-IR'])
})

async function invite(page:Page, initial:number) {
  const state = {balance:initial,generated:0,transfers:0,withdrawals:0}
  await respond(page,'user/comm/config',{currency:'CNY',currency_symbol:'¥',withdraw_close:0,withdraw_methods:['Demo']})
  await page.route('**/user/info',route => route.fulfill({json:{data:{
    email:'reader@example.test',commission_balance:state.balance,balance:0,
  }}}))
  await page.route('**/user/invite/fetch',route => route.fulfill({json:{data:{
    stat:[1,1400,300,10,state.balance],
    codes:state.generated?[{id:1,code:'SAMPLE12',status:0,created_at:1700000000}]:[],
  }}}))
  await page.route('**/user/invite/details*',route => route.fulfill({json:{data:[],total:0}}))
  await page.route('**/user/invite/save',route => {
    expect(route.request().method()).toBe('GET')
    state.generated++
    return state.generated === 1 ? route.fulfill({json:{data:true}}) :
      route.fulfill({status:500,json:{message:'The maximum number of creations has been reached'}})
  })
  // Only test doubles may receive commission actions.
  await page.route('**/user/transfer',route => {
    expect(route.request().postDataJSON()).toEqual({transfer_amount:1234})
    state.transfers++
    state.balance -= 1234
    return route.fulfill({json:{data:true}})
  })
  await page.route('**/user/ticket/withdraw',route => {
    expect(route.request().postDataJSON()).toEqual({withdraw_method:'Demo',withdraw_account:'test-account'})
    state.withdrawals++
    return route.fulfill({json:{data:true}})
  })
  await page.goto(preview+'invite')
  await expect(page.getByTestId('user-invite')).toBeVisible()
  return state
}

test('no automatic invite generation, quota rejection, insufficient balance',async ({page,request}) => {
  await customer(request,page)
  const state = await invite(page,0)
  await page.reload()
  await expect(page.getByTestId('user-invite')).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  expect(state.generated).toBe(0)
  await page.getByTestId('invite-generate').click()
  await expect(page.getByTestId('user-invite')).toContainText('SAMPLE12')
  await page.getByTestId('invite-generate').click()
  await expect(page.getByRole('alert').first()).toBeVisible()
  await page.getByTestId('invite-transfer').click()
  await expect(page.getByTestId('invite-confirm')).toBeDisabled()
  await page.getByTestId('invite-cancel').click()
  expect(state).toEqual({balance:0,generated:2,transfers:0,withdrawals:0})
})

test('simulated transfer and withdrawal require explicit submission',async ({page,request}) => {
  await customer(request,page)
  const state = await invite(page,10000)
  await page.getByTestId('invite-transfer').click()
  await page.getByTestId('invite-amount').fill('101')
  await expect(page.getByTestId('invite-confirm')).toBeDisabled()
  await page.getByTestId('invite-amount').fill('12.34')
  await page.getByTestId('invite-confirm').click()
  await expect(page.getByTestId('user-invite')).toContainText('87.66')
  await page.getByTestId('invite-withdraw').click()
  await page.getByTestId('invite-method').selectOption('Demo')
  await page.getByTestId('invite-account').fill('test-account')
  await expect(page.getByTestId('invite-confirm')).toBeEnabled()
  await page.screenshot({path:'test-results/P6-withdraw.png',animations:'disabled'})
  expect(state.withdrawals).toBe(0)
  await page.getByTestId('invite-confirm').click()
  await expect(page.getByTestId('user-tickets')).toBeVisible()
  expect(state).toEqual({balance:8766,generated:0,transfers:1,withdrawals:1})
})

test('commission history pages fail independently and a lost transfer is never replayed',async ({page,request}) => {
  await customer(request,page)
  const state = await invite(page,10000)
  let calls = 0
  await page.route('**/user/invite/details*',route => {
    const current = Number(new URL(route.request().url()).searchParams.get('current') ?? 1)
    calls++
    if (calls === 1) return route.fulfill({status:500,json:{message:'Unavailable'}})
    return route.fulfill({json:{total:11,data:[{id:current,created_at:1700000000,get_amount:current*135}]}})
  })
  await page.reload()
  await expect(page.getByTestId('invite-balance')).toContainText('100.00')
  await page.getByRole('button',{name:'Retry'}).click()
  await expect(page.getByTestId('user-invite')).toContainText('1.35')
  await page.getByTestId('invite-next').click()
  await expect(page.getByTestId('user-invite')).toContainText('2.70')
  await expect(page.getByTestId('invite-next')).toBeDisabled()
  await page.route('**/user/transfer',route => {state.transfers++;return route.abort()})
  await page.getByTestId('invite-transfer').click()
  await page.getByTestId('invite-amount').fill('۱۲٫۳۴')
  await page.getByTestId('invite-confirm').click()
  await expect(page.getByTestId('invite-unresolved')).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('invite-unresolved')).toBeVisible()
  await expect(page.getByTestId('invite-transfer')).toBeDisabled()
  expect(state.transfers).toBe(1)
  expect(state.generated).toBe(0)
})

test('ticket validation and server policy preserve a rejected draft without replay',async ({page,request}) => {
  await customer(request,page)
  let writes = 0
  await page.route('**/user/ticket/save',route => {
    writes++
    return route.fulfill({status:500,json:{message:'当前套餐不允许发起工单'}})
  })
  await page.goto(preview+'ticket')
  await page.getByTestId('ticket-new').click()
  await page.getByTestId('ticket-submit').click()
  await expect(page.getByTestId('ticket-subject')).toBeFocused()
  expect(writes).toBe(0)
  await page.getByTestId('ticket-subject').fill('Question')
  await page.getByTestId('ticket-level').selectOption('0')
  await page.getByTestId('ticket-body').fill('Keep this draft')
  await page.getByTestId('ticket-submit').click()
  await expect(page.getByRole('alert').first()).toBeVisible()
  await expect(page.getByTestId('ticket-submit')).toBeDisabled()
  await expect(page.getByTestId('ticket-body')).toHaveValue('Keep this draft')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('ticket-new')).toBeFocused()
  expect(writes).toBe(1)
})
