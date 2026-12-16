import { test, expect } from '@playwright/test'
import { customer, legacy, preview } from './customer'
import { isolate, origin } from './session'

test.beforeEach(isolate)

const screens = [
  ['U09', 'plan', 'user-plans', '.block-header.plan'],
  ['U10', 'plan/2', 'user-plan-detail', '.v2board-select'],
  ['U11', 'order', 'user-orders', 'tbody td'],
  ['U12', 'order/E2E-COMPLETE-001', 'user-order-detail', '.v2board-order-info'],
  ['U13', 'invite', 'user-invite', '.display-4'],
  ['U14', 'knowledge', 'user-knowledge', '.v2board-knowledge-search-bar'],
  ['U15', 'ticket', 'user-tickets', 'tbody td'],
  ['U16', 'ticket/1', 'user-ticket-thread', '.js-chat-messages'],
] as const

test('legacy customer commerce and support references', async ({page,request}) => {
  await page.context().addCookies([{url:origin,name:'i18n',value:'en-US'}])
  await customer(request,page,2)
  await page.evaluate(() => localStorage.setItem('umi_locale','en-US'))
  for (const [id,path,,selector] of screens) {
    await page.goto('about:blank')
    await page.goto(legacy + path)
    await expect(page.locator(selector).first(),id).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({path:'test-results/P6-'+id+'-legacy.png',animations:'disabled'})
  }
})

for (const language of ['en-US','fa-IR','zh-CN','zh-TW','ja-JP','vi-VN','ko-KR']) {
  test('commerce and support layouts in '+language,async ({page,request}) => {
    test.setTimeout(80000)
    await page.context().addCookies([{url:origin,name:'i18n',value:language}])
    await customer(request,page,2)
    const issues:string[] = []
    page.on('pageerror',error => issues.push(error.name))
    page.on('console',message => {
      if (message.type() === 'error' || message.type() === 'warning') issues.push(message.text().slice(0,120))
    })
    page.on('request',req => {
      const url = new URL(req.url())
      if (req.method() !== 'GET' || /invite\/save|\/umi.js|\/build\/v2board\/admin\//.test(url.pathname))
        issues.push(url.pathname)
      if (url.pathname.startsWith('/api/v1/') && req.headers()['content-language'] !== language)
        issues.push('language '+url.pathname)
    })
    for (const [id,path,marker] of screens) {
      await page.goto('about:blank')
      await page.goto(preview+path)
      await expect(page.getByTestId(marker),id).toBeVisible()
      await expect(page).toHaveURL(origin+preview+path)
      await expect(page).toHaveTitle(/\S+/)
      await expect(page.locator('html')).toHaveAttribute('dir',language==='fa-IR'?'rtl':'ltr')
      await expect(page.locator('html')).toHaveAttribute('lang',language)
      await expect(page.locator('vite-error-overlay')).toHaveCount(0)
      for (const [width,height] of [[1440,900],[768,1024],[390,844]] as const) {
        await page.setViewportSize({width,height})
        await page.evaluate(async () => {
          await document.fonts.ready
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        })
        if (['en-US','fa-IR','zh-CN'].includes(language)) {
          await page.screenshot({path:'test-results/P6-'+id+'-'+language+'-'+width+'.png',animations:'disabled'})
        }
        expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),id+' @'+width).toBeLessThanOrEqual(1)
      }
    }
    expect(issues).toEqual([])
  })
}

test('direct access as a guest or with an expired session never shows the prior account',async ({page}) => {
  test.setTimeout(50000)
  for (const [,path,marker] of screens) {
    await page.goto(preview+path)
    await expect(page.getByTestId('login-submit')).toBeEnabled()
    await page.evaluate(() => localStorage.setItem('authorization','expired'))
    await page.goto(preview+path)
    await expect(page.getByTestId('login-submit')).toBeEnabled()
    await expect(page).toHaveURL(origin+preview+'login?redirect='+encodeURIComponent(path))
    await page.reload()
    await expect(page.getByTestId('login-submit')).toBeEnabled()
    await expect(page.getByTestId(marker)).toHaveCount(0)
  }
})
