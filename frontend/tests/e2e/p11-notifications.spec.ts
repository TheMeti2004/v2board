import { test, expect } from '@playwright/test'
import { isolate, origin, signIn, state } from './session'
import { btn, path } from './admin'

test.beforeEach(isolate)

const loginLink = 'https://panel.example.test/#/login?token=Example_123&from=message'
const names = { 'en-US':'Hello,', 'fa-IR':'سلام،', 'zh-CN':'您好！', 'ru-RU':'Здравствуйте!' }

for (const family of ['default','classic']) for (const [locale,greeting] of Object.entries(names)) {
  test('P11.7 renders five '+family+' emails in '+locale+' on mobile and desktop',async ({page,request})=>{
    await state(request)
    const errors:string[] = []
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{ if (['error','warning'].includes(m.type())) errors.push(m.text()) })
    for (const kind of ['mailLogin','verify','notify','remindTraffic','remindExpire']) {
      const address = origin+'/__e2e/mail/'+family+'/'+locale+'/'+kind
      const result = await page.goto(address)
      expect(result?.status()).toBe(200)
      await expect(page).toHaveURL(address)
      await expect(page).toHaveTitle(/\S/)
      const body = page.locator('body')
      await expect(body).toContainText(greeting)
      await expect(body).not.toContainText('notifications.')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await expect(page.locator('html')).toHaveAttribute('dir', locale==='fa-IR'?'rtl':'ltr')
      await expect(page.locator('vite-error-overlay, #webpack-dev-server-client-overlay')).toHaveCount(0)
      if(kind==='mailLogin') await expect(page.locator('a[dir=ltr]')).toHaveAttribute('href',loginLink)
      if(kind==='verify') await expect(page.locator('strong')).toHaveText('012345')
      if(kind==='notify') await expect(body).toContainText('Original text <test> & :name')
      if(kind==='remindExpire') await expect(body).toContainText('2026-12-19 12:30:00 AM Asia/Tehran (+03:30)')
      for(const width of [1440,390]) {
        await page.setViewportSize({width,height:width===390?844:900})
        await page.evaluate(()=>document.fonts.ready)
        expect(await page.evaluate(()=>document.documentElement.scrollWidth),kind+' '+width).toBeLessThanOrEqual(width+1)
        if(process.env.P117_CAPTURE && ((locale==='fa-IR' && kind==='verify') ||
            (locale==='ru-RU' && kind==='remindExpire') || (locale==='zh-CN' && kind==='mailLogin'))) {
          await page.locator(family==='classic'?'.content':'body > div > table').first().screenshot({
            path:process.env.P117_CAPTURE+'/'+[family,locale,kind,width].join('-')+'.png',
          })
        }
      }
    }
    expect(errors).toEqual([])
  })
}

test('P11.7 admin confirmation sends just one test email to the isolated array mailer', async ({page,request})=>{
  await signIn(request,page)
  await page.setExtraHTTPHeaders({'X-E2E-Panel-Language':'enabled'})
  await page.goto('/api/v1/health')
  await page.evaluate(()=>localStorage.setItem('v2board.admin.language.v1','fa-IR'))
  let attempts = 0
  page.on('request',r=>{if(r.url().endsWith('/config/testSendMail')) attempts++})
  await page.goto(path('config/system'))
  await expect(page.locator('html')).toHaveAttribute('lang','fa-IR')
  await btn(page,'system-tab-email').click()
  await btn(page,'system-test-mail').click()
  await btn(page,'confirm-cancel').click()
  expect(attempts).toBe(0)
  await btn(page,'system-test-mail').click()
  const posted = page.waitForResponse(r=>r.url().endsWith('/config/testSendMail'))
  await btn(page,'confirm-accept').click()
  const response = await posted
  expect(response.status()).toBe(200)
  const {log} = await response.json()
  expect(log.email).toBe('sample0@example.test')
  expect(log.error).toBeNull()
  expect(Object.keys(log.config).every(k=>['host','port','username','encryption'].includes(k))).toBe(true)
  expect(attempts).toBe(1)
  await expect(page.locator('.ant-alert-success')).toBeVisible()
})
