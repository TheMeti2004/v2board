import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { isolate, login, origin } from './session'
import { customer } from './customer'

const switches = { 'X-E2E-Panel-Account':'enabled', 'X-E2E-Panel-Language':'enabled', 'X-E2E-Panel-Time':'enabled' }
test.use({extraHTTPHeaders:switches, locale:'en-US', reducedMotion:'reduce', timezoneId:'Asia/Tokyo'})
test.beforeEach(isolate)

type Panel = 'admin' | 'user'
const url = (panel:Panel, ui:string, route = panel === 'user' ? 'profile' : 'dashboard') =>
  origin + (panel === 'admin' ? '/test-admin' : '/') + '?ui=' + ui + '#/' + route
const api = (panel:Panel) => origin + '/api/v1/' + (panel === 'admin' ? 'test-admin' : 'user') + '/preferences'
const field = (page:Page,name:string) => page.getByTestId('personal-'+name)
const dialog = (page:Page) => page.getByTestId('account-preferences')
const choice = (page:Page, panel:Panel) => page.evaluate(panel => localStorage.getItem('v2board.'+panel+'.language.v1'),panel)
const switchTo = (page:Page, panel:Panel, code:string) =>
  page.evaluate(({panel,code})=>localStorage.setItem('v2board.'+panel+'.language.v1',code),{panel,code})

async function read(request:APIRequestContext,token:string,panel:Panel='user') {
  const response = await request.get(api(panel),{headers:{Authorization:token}})
  expect(response.status()).toBe(200)
  expect(response.headers()['cache-control']).toContain('no-store')
  return (await response.json()).data
}
async function set(request:APIRequestContext,token:string,patch:object,panel:Panel='user') {
  const {version} = await read(request,token,panel)
  const response = await request.post(api(panel),{headers:{Authorization:token},data:{version,...patch}})
  expect(response.status()).toBe(200)
  return (await response.json()).data
}
function monitor(page:Page) {
  const issues:string[] = []
  page.on('pageerror',err=>issues.push(err.message))
  page.on('console',message=>{if(['warning','error'].includes(message.type())) issues.push(message.text().slice(0,100))})
  page.on('response',response=>{if(response.status()>=400)issues.push(String(response.status())+' '+new URL(response.url()).pathname)})
  return async (address:string)=>{
    await expect(page).toHaveURL(address)
    await expect(page).toHaveTitle(/\S/)
    await expect(page.locator('vite-error-overlay, #webpack-dev-server-client-overlay')).toHaveCount(0)
    expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1)).toBe(true)
    expect(issues).toEqual([])
  }
}
async function open(page:Page,panel:Panel) {
  if(panel==='admin') await page.locator('#page-header .fa-user-circle,[data-testid=admin-account]').first().click()
  await field(page,'open').click()
  await expect(dialog(page)).toBeVisible()
  await expect(field(page,'language')).toBeVisible()
}
async function save(page:Page,panel:Panel) {
  const result = page.waitForResponse(r=>r.url()===api(panel) && r.request().method()==='POST')
  const reload = page.waitForEvent('domcontentloaded')
  await field(page,'save').click()
  expect((await result).status()).toBe(200)
  await reload
}
async function capture(page:Page, name:string) {
  await page.evaluate(()=>document.fonts.ready)
  expect(await dialog(page).evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true)
  if (process.env.P116_CAPTURE) await dialog(page).screenshot({path:process.env.P116_CAPTURE+'/'+name+'.png',animations:'disabled'})
}

for (const ui of ['preview','legacy']) {
  for (const panel of ['admin','user'] as const) test('P11.6 explicit save, cancel and reset '+panel+' '+ui, async ({page,request})=>{
    const token = await customer(request,page,panel==='user' ? (ui==='preview'?1:2) : 0)
    const address = url(panel,ui)
    await switchTo(page,panel,'fa-IR')
    const finish = monitor(page)
    const writes:unknown[]=[]
    page.on('request',r=>{if(r.url()===api(panel) && r.method()==='POST') writes.push(r.postDataJSON())})
    const before = await read(request,token,panel)
    await page.goto(address)
    await expect(page.locator('script[src*="/umi.js"]')).toHaveCount(ui==='legacy'?1:0)
    if (ui==='preview' || panel==='admin') {
      const picker = panel==='admin' ? page.locator('.admin-language select') : page.getByTestId('user-language')
      await picker.selectOption('zh-CN')
      await expect(field(page,'language')).toHaveValue('zh-CN')
      await page.keyboard.press('Escape')
      await expect(dialog(page)).toHaveCount(0)
      expect(await choice(page,panel)).toBe('fa-IR')
    }
    await open(page,panel)
    await expect(field(page,'save')).toBeDisabled()
    await field(page,'language').selectOption('zh-CN')
    await field(page,'cancel').click()
    await expect(dialog(page)).toHaveCount(0)
    expect(writes).toEqual([])
    await open(page,panel)
    await field(page,'language').selectOption('ru-RU')
    await field(page,'timeZone').selectOption('Asia/Tehran')
    await field(page,'dateFormat').selectOption('DMY')
    await field(page,'hourCycle').selectOption('h12')
    await expect(field(page,'preview')).toContainText('15-12-2026 03:30:00 PM Asia/Tehran')
    await expect(page.locator('html')).toHaveAttribute('lang',before.language===null?'en-US':'fa-IR')
    await capture(page,panel+'-'+ui)
    await save(page,panel)
    const display = {timeZone:'Asia/Tehran',dateFormat:'DMY',hourCycle:'h12'}
    expect(writes).toEqual([{version:before.version,language:'ru-RU',display}])
    await expect(page.locator('html')).toHaveAttribute('lang','ru-RU')
    expect(await page.evaluate(()=>window.panelTime.format(1797627600))).toBe('19-12-2026 12:30:00 AM Asia/Tehran')
    await open(page,panel)
    await field(page,'dateFormat').selectOption('MDY')
    await save(page,panel)
    expect(writes[1]).toMatchObject({display:{dateFormat:'MDY'}})
    expect(Object.keys(writes[1] as object).sort()).toEqual(['display','version'])
    await open(page,panel)
    await field(page,'reset').click()
    await save(page,panel)
    await expect(page.locator('html')).toHaveAttribute('lang','en-US')
    expect(await page.evaluate(()=>window.panelPreferences?.display())).toBeNull()
    expect(await choice(page,panel)).toBe('fa-IR')
    expect(await read(request,token,panel)).toMatchObject({language:null,display:{timeZone:null,dateFormat:null,hourCycle:null}})
    await finish(address)
  })
}

test('P11.6 owners and panels remain separate across concurrent first writes, rollback and guest reads',async ({request})=>{
  const token = await login(request,0)
  const user = await login(request,4)
  const {version} = await read(request,token)
  expect((await request.get(api('admin'),{headers:{Authorization:user}})).status()).toBe(403)
  expect((await request.post(api('user'),{headers:{Authorization:user},data:{language:'fa-IR',version}})).status()).toBe(409)
  const writes = await Promise.all(['ru-RU','zh-CN'].map(language=>request.post(api('user'),{
    headers:{Authorization:token},data:{language,version}})))
  expect(writes.map(r=>r.status()).sort()).toEqual([200,409])
  const after = await read(request,token)
  expect(['ru-RU','zh-CN']).toContain(after.language)
  expect((await read(request,token,'admin')).language).toBeFalsy()
  expect((await read(request,user)).language).toBeUndefined()
  expect((await request.get(api('user'),{headers:{Authorization:token,'X-E2E-Panel-Account':'disabled'}})).status()).toBe(403)
  expect(await read(request,token)).toEqual(after)
  const guest = await request.get('/api/v1/guest/comm/config')
  expect(await guest.text()).not.toContain(after.version)
  await set(request,token,{language:null})
})

test('P11.6 independent devices sync on load and resolve a stale draft without overwriting', async ({page,request,browser})=>{
  const token = await customer(request,page,3)
  const other = await browser.newContext({baseURL:origin,extraHTTPHeaders:switches,timezoneId:'America/New_York',
    locale:'zh-CN',serviceWorkers:'block',viewport:{width:390,height:844},reducedMotion:'reduce'})
  try {
    const phone = await other.newPage()
    await isolate({page:phone})
    await customer(request,phone,3)
    await switchTo(phone,'user','fa-IR')
    await page.goto(url('user','preview'))
    await phone.goto(url('user','legacy'))
    await open(page,'user')
    await open(phone,'user')
    await field(phone,'language').selectOption('zh-CN')
    await field(page,'language').selectOption('ru-RU')
    await field(page,'timeZone').selectOption('Europe/Berlin')
    await save(page,'user')
    const conflict = phone.waitForResponse(r=>r.url()===api('user') && r.request().method()==='POST')
    await field(phone,'save').click()
    expect((await conflict).status()).toBe(409)
    await expect(dialog(phone).getByRole('alert')).toContainText('پیش‌نویس')
    await expect(field(phone,'language')).toHaveValue('zh-CN')
    await expect(field(phone,'save')).toBeDisabled()
    expect((await read(request,token)).language).toBe('ru-RU')
    phone.once('dialog',d=>d.dismiss())
    await field(phone,'reload').click()
    await expect(field(phone,'language')).toHaveValue('zh-CN')
    phone.once('dialog',d=>d.accept())
    await field(phone,'reload').click()
    await expect(field(phone,'language')).toHaveValue('ru-RU')
    await expect(field(phone,'timeZone')).toHaveValue('Europe/Berlin')
    await field(phone,'cancel').click()
    await open(phone,'user')
    await expect(field(phone,'language')).toHaveValue('ru-RU')
    await field(phone,'cancel').click()
    await phone.reload()
    await expect(phone.locator('html')).toHaveAttribute('lang','ru-RU')
    await open(phone,'user')
    await capture(phone,'phone-ru')
    await field(phone,'language').selectOption('fa-IR')
    await save(phone,'user')
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('lang','fa-IR')
    await expect(page.locator('html')).toHaveAttribute('dir','rtl')
    expect(await page.evaluate(()=>window.panelTime.zone())).toBe('Europe/Berlin')
    await open(phone,'user')
    await capture(phone,'phone-fa')
    expect(await choice(phone,'user')).toBe('fa-IR')
    expect(await choice(page,'user')).toBeNull()
  } finally { await other.close() }
})

test('P11.6 network failures preserve the draft and never replay a write',async ({page,request})=>{
  const token = await customer(request,page,5)
  let mode = 'offline'
  let writes = 0
  await page.route(api('user'),async route=>{
    if(mode==='offline') return route.abort()
    if(route.request().method()==='POST'){
      writes++
      await route.fetch()
      return route.abort()
    }
    await route.continue()
  })
  await page.goto(url('user','preview'))
  await field(page,'open').click()
  await expect(dialog(page).getByRole('alert')).toContainText('unavailable')
  mode='uncertain'
  await field(page,'reload').click()
  await field(page,'language').selectOption('zh-CN')
  await field(page,'save').dblclick()
  await expect(dialog(page).getByRole('alert')).toContainText('confirm')
  await expect(field(page,'language')).toHaveValue('zh-CN')
  await expect(field(page,'save')).toBeDisabled()
  expect((await read(request,token)).language).toBe('zh-CN')
  page.once('dialog',d=>d.accept())
  await field(page,'reload').click()
  await expect(dialog(page).getByRole('alert')).toBeEmpty()
  await expect(field(page,'save')).toBeDisabled()
  expect(writes).toBe(1)
})

test('P11.6 missing table response keeps the page usable and makes no writes',async ({page,request})=>{
  await customer(request,page,4)
  const methods:string[] = []
  await page.route(api('user'),route=>{
    methods.push(route.request().method())
    return route.fulfill({json:{data:null}})
  })
  await page.goto(url('user','preview'))
  await field(page,'open').click()
  await expect(dialog(page).getByRole('alert')).toContainText('unavailable')
  await expect(field(page,'save')).toBeDisabled()
  await field(page,'cancel').click()
  await page.getByTestId('user-language').selectOption('zh-CN')
  await expect(page.locator('html')).toHaveAttribute('lang','zh-CN')
  expect(await choice(page,'user')).toBe('zh-CN')
  expect(methods).toEqual(['GET','GET','GET'])
})

test('P11.6 a late response from the previous identity cannot apply a preference',async ({page,request})=>{
  const first = await customer(request,page,6)
  const second = await login(request,7)
  await set(request,first,{language:'ru-RU',display:{timeZone:'America/New_York'}})
  await set(request,second,{language:'fa-IR',display:{timeZone:'Asia/Tehran'}})
  let release!:()=>void
  const pause = new Promise<void>(resolve=>{release=resolve})
  let started!:()=>void
  const pending = new Promise<void>(resolve=>{started=resolve})
  await page.route(api('user'),async route=>{
    const response=await route.fetch()
    started()
    await pause
    await route.fulfill({response}).catch(()=>{})
  },{times:1})
  await page.goto(url('user','preview'),{waitUntil:'commit'})
  await pending
  await page.evaluate(token=>localStorage.setItem('authorization',token),second)
  release()
  await expect(page.locator('html')).toHaveAttribute('lang','fa-IR')
  await expect(field(page,'open')).toBeVisible()
  expect(await page.evaluate(()=>window.panelTime.zone())).toBe('Asia/Tehran')
  await open(page,'user')
  await expect(field(page,'language')).toHaveValue('fa-IR')
  expect(await choice(page,'user')).toBeNull()
})

for (const ui of ['preview','legacy']) for (const panel of ['user','admin'] as const) {
  test('P11.6 real login, logout and no transfer to the next account '+panel+' '+ui, async ({page,request})=>{
    const first = panel==='user'?6:0
    const token = await login(request,first)
    await set(request,token,{language:'ru-RU',display:{timeZone:'America/New_York'}},panel)
    if(panel==='user') await set(request,await login(request,7),{language:'fa-IR',display:{timeZone:'Asia/Tehran'}})
    await page.goto('/api/v1/health')
    await switchTo(page,panel,'zh-CN')
    await page.goto(url(panel,ui,'login'))
    const submit = page.locator('button.font-w400, [data-testid=login-submit]').first()
    const enter = async (id:number)=>{
      await page.locator('input[type=text]').first().fill('sample'+id+'@example.test')
      await page.locator('input[type=password]').fill(process.env.E2E_PASSWORD!)
      await submit.click()
    }
    await expect(page.locator('html')).toHaveAttribute('lang','zh-CN')
    await enter(first)
    await expect(page.locator('html')).toHaveAttribute('lang','ru-RU')
    expect(await page.evaluate(()=>window.panelTime.zone())).toBe('America/New_York')
    await page.locator('#page-header .fa-user-circle,[data-testid='+panel+'-account]').first().click()
    await page.getByText('Выйти',{exact:true}).first().click()
    await expect(submit).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang','zh-CN')
    expect(await choice(page,panel)).toBe('zh-CN')
    expect(await page.evaluate(()=>window.panelPreferences?.display())).toBeNull()
    if(panel==='user'){
      await enter(7)
      await expect(page.locator('html')).toHaveAttribute('lang','fa-IR')
      expect(await page.evaluate(()=>window.panelTime.zone())).toBe('Asia/Tehran')
    }
  })
}

test('P11.6 a failed legacy asset waits for an explicit reload',async ({page,request})=>{
  await customer(request,page,4)
  let loads = 0
  await page.route('**/assets/umi.js?*',async route=>{
    if (++loads === 1) return route.abort()
    await route.continue()
  })
  await page.goto(url('user','legacy'))
  await page.getByRole('button',{name:'Retry loading the panel'}).click()
  await open(page,'user')
  expect(loads).toBe(2)
})

test('P11.6 each feature can be rolled back separately without losing the other choice',async ({page,request})=>{
  const token = await customer(request,page,4)
  const address = url('user','preview')
  await set(request,token,{language:'ru-RU',display:{timeZone:'Europe/Berlin'}})
  await page.setExtraHTTPHeaders({...switches,'X-E2E-Panel-Time':'disabled'})
  await page.goto(address)
  await open(page,'user')
  await expect(field(page,'timeZone')).toHaveCount(0)
  await field(page,'language').selectOption('zh-CN')
  await save(page,'user')
  expect(await read(request,token)).toMatchObject({language:'zh-CN',display:{timeZone:'Europe/Berlin'}})

  await page.setExtraHTTPHeaders({...switches,'X-E2E-Panel-Language':'disabled'})
  await page.reload()
  await field(page,'open').click()
  await expect(field(page,'language')).toHaveCount(0)
  await expect(field(page,'timeZone')).toHaveValue('Europe/Berlin')
  await field(page,'timeZone').selectOption('UTC')
  await save(page,'user')
  await expect(field(page,'open')).toBeVisible()
  expect(await read(request,token)).toMatchObject({language:'zh-CN',display:{timeZone:'UTC'}})
  await page.getByTestId('user-language').selectOption('fa-IR')
  await expect(page.locator('html')).toHaveAttribute('lang','fa-IR')
  await expect(dialog(page)).toHaveCount(0)

  await page.setExtraHTTPHeaders({...switches,'X-E2E-Panel-Account':'disabled'})
  await page.reload()
  await expect(page.getByTestId('user-language')).toBeVisible()
  await expect(field(page,'open')).toHaveCount(0)
  await expect(page.locator('script[src*="/account-preferences.js"]')).toHaveCount(0)
  await page.setExtraHTTPHeaders(switches)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang','zh-CN')
  await open(page,'user')
  await expect(field(page,'timeZone')).toHaveValue('UTC')
})

test('P11.6 two tabs use distinct panel preferences and clear the open draft after logout',async ({page,request,context})=>{
  const token = await customer(request,page,0)
  await set(request,token,{language:'ru-RU',display:{timeZone:'Europe/Berlin'}},'admin')
  await set(request,token,{language:'fa-IR',display:{timeZone:'Asia/Tehran'}})
  await page.goto(url('admin','preview'))
  const user = await context.newPage()
  await user.goto(url('user','legacy'))
  await expect(page.locator('html')).toHaveAttribute('lang','ru-RU')
  await expect(user.locator('html')).toHaveAttribute('lang','fa-IR')
  await open(user,'user')
  await expect(field(user,'timeZone')).toHaveValue('Asia/Tehran')
  await field(user,'language').selectOption('zh-CN')
  expect(await page.evaluate(()=>window.panelTime.zone())).toBe('Europe/Berlin')
  await page.getByTestId('admin-account').click()
  await page.getByText('Выйти',{exact:true}).first().click()
  await expect(page.getByTestId('login-submit')).toBeVisible()
  await expect(user).toHaveURL(/#\/login/)
  await expect(user.locator('input[type=password]')).toBeVisible()
  await expect(dialog(user)).toHaveCount(0)
  for(const tab of [page,user]) {
    await expect(tab.locator('html')).toHaveAttribute('lang','en-US')
    expect(await tab.evaluate(()=>window.panelPreferences?.display())).toBeNull()
  }
  await user.close()
})
