import { expect,test } from '@playwright/test'
import { capture, customer, legacy, preview } from './customer'
import { isolate, origin } from './session'

test.beforeEach(isolate)

const guest = [['U01','login','login-submit'],['U02','','login-submit'],
  ['U03','register','register-submit'],['U04','forgetpassword','forget-submit']] as const
const account = [['U05','dashboard','dashboard-usage'], ['U06','profile','profile-deposit'],
  ['U07','node','user-nodes'], ['U08','traffic','user-traffic']] as const

for (const locale of ['en-US','fa-IR','zh-CN','zh-TW','ko-KR','vi-VN','ja-JP']) {
  test('customer pages in '+locale,async ({page,request}) => {
    test.setTimeout(80000)
    const errors:string[] = []
    const requests:string[] = []
    const headers:string[] = []
    await page.context().addCookies([{url:origin,name:'i18n',value:locale}])
    await page.addInitScript(() => {
      if (location.origin === 'http://127.0.0.1:18080') {
        localStorage.setItem('v2board.admin.locale','zh-CN')
        localStorage.setItem('umi_locale','vi-VN')
      }
    })
    page.on('pageerror',error => errors.push(error.name))
    page.on('console',message => { if (message.type()==='error') errors.push(message.type()) })
    page.on('request',req => {
      const url = new URL(req.url())
      if (req.method() !== 'GET' || /resetSecurity|unbindTelegram|invite\/save|\/umi.js|\/build\/v2board\/admin\//.test(url.pathname))
        requests.push(url.pathname)
      if (url.pathname.startsWith('/api/v1/') && url.pathname !== '/api/v1/health')
        headers.push(req.headers()['content-language'] ?? '')
    })
    for (const [id,path,marker] of [...guest,...account]) {
      if (id === 'U05') await customer(request,page)
      await page.goto('about:blank')
      await page.goto(preview+path)
      await expect(page.getByTestId(marker),id).toBeVisible()
      if (id === 'U04') await expect(page.getByTestId('send-code')).toBeEnabled()
      if (id === 'U06') await expect(page.getByTestId('profile-dialog')).toBeHidden()
      if (id === 'U08') await expect(page.locator('.ant-empty-normal svg')).toBeVisible()
      await expect(page.getByTestId('user-language')).toHaveValue(locale)
      await expect(page.locator('html')).toHaveAttribute('dir',locale === 'fa-IR'?'rtl':'ltr')
      expect(await page.evaluate(() => [localStorage.getItem('umi_locale'), localStorage.getItem('v2board.admin.locale')]))
        .toEqual([locale,'zh-CN'])
      await expect(page.locator('vite-error-overlay')).toHaveCount(0)
      for (const [width,height] of [[1440,900],[768,1024],[390,844]] as const) {
        await page.setViewportSize({width,height})
        if (['en-US','fa-IR','zh-CN'].includes(locale)) await capture(page,id+'-'+locale+'-'+width)
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
        expect.soft(overflow,id+' @'+width).toBeLessThanOrEqual(1)
      }
    }
    expect(requests).toEqual([])
    expect(errors).toEqual([])
    expect([...new Set(headers)]).toEqual([locale])
  })
}

test('previous customer theme remains available for comparison',async ({page,request}) => {
  for (const [id,path] of [...guest,...account]) {
    if (id === 'U05') await customer(request,page)
    await page.goto('about:blank')
    await page.goto(legacy+path)
    const ready = id < 'U05' ? 'input[type=password]' : id === 'U06' ? 'input[type=password]' :
      id === 'U05' ? '.progress, .progress-bar' : id === 'U07' ? '.alert-dark, .ant-table' : '.ant-table'
    await expect(page.locator(ready).first(),id).toBeVisible()
    await capture(page,id+'-legacy')
  }
})

test('all private pages reject guests and expired sessions before rendering account data',async ({page}) => {
  for (const [,path] of account) {
    await page.goto(preview+path)
    await expect(page.getByTestId('login-submit')).toBeEnabled()
    await page.evaluate(() => localStorage.setItem('authorization','expired'))
    await page.goto(preview+path)
    await expect(page.getByTestId('login-submit')).toBeEnabled()
    await page.reload()
    await expect(page.getByTestId('login-submit')).toBeEnabled()
    await expect(page.locator('#sidebar')).toHaveCount(0)
  }
})

test('customer cookie, store and browser language also agree across the legacy boundary',async ({page,request}) => {
  await page.goto('/api/v1/health')
  await page.evaluate(() => localStorage.setItem('umi_locale','ja-JP'))
  await page.goto(legacy+'login')
  await expect(page.locator('input[type=password]')).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('umi_locale'))).toBe('en-US')
  await page.goto(preview+'login')
  await expect(page.getByTestId('user-language')).toHaveValue('en-US')
  await page.getByTestId('user-language').selectOption('fa-IR')
  await expect(page.locator('html')).toHaveAttribute('dir','rtl')
  await page.reload()
  await expect(page.getByTestId('user-language')).toHaveValue('fa-IR')
  await customer(request,page)
  await page.goto(preview+'dashboard')
  await expect(page.getByTestId('dashboard-usage')).toBeVisible()
  await page.locator('#sidebar a[href="#/plan"]').click()
  await expect(page.locator('#page-header')).toBeVisible()
  await expect(page.getByTestId('user-plans')).toBeVisible()
  await expect(page.getByTestId('user-language')).toHaveValue('fa-IR')
  expect(await page.evaluate(() => localStorage.getItem('umi_locale'))).toBe('fa-IR')
  await page.goBack()
  await expect(page.getByTestId('dashboard-usage')).toBeVisible()
  await expect(page.getByTestId('user-language')).toHaveValue('fa-IR')
  await page.setViewportSize({width:390,height:844})
  await expect(page.locator('#sidebar')).toHaveAttribute('inert','')
  await page.getByTestId('user-menu').click()
  await expect(page.locator('#sidebar button')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('user-menu')).toBeFocused()
  await page.getByTestId('user-menu').click()
  await page.locator('#sidebar a[href="#/ticket"]').click()
  await expect(page.locator('#page-header')).toBeVisible()
  await expect(page.getByTestId('user-tickets')).toBeVisible()
  await expect(page.getByTestId('user-language')).toHaveValue('fa-IR')
  await page.goBack()
  await expect(page.getByTestId('dashboard-usage')).toBeVisible()
})
