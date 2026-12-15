import { expect, test } from '@playwright/test'
import { isolate, signIn, state } from './session'

test.beforeEach(isolate)

const screens = [
  ['A12','coupon','coupon-add'],
  ['A13','giftcard','giftcard-add'],
  ['A14','config/system','system-app_name'],
  ['A15','config/theme','theme-customize'],
  ['A16','config/payment','payment-add'],
  ['A17','queue','queue-stats'],
  ['A18','server/route','route-add'],
  ['A19','server/manage','node-add'],
] as const

for (const locale of ['en-US','fa-IR','zh-CN']) {
  test('P4 independent entries, layout and navigation for ' + locale, async ({page,request}) => {
    test.setTimeout(80000)
    await state(request)
    await signIn(request,page)
    const errors: string[] = []
    const writes: string[] = []
    page.on('pageerror', error => errors.push(error.name))
    page.on('request', r => { if (r.method() !== 'GET') writes.push(new URL(r.url()).pathname) })
    await page.addInitScript(lang => {
      if (location.origin === 'http://127.0.0.1:18080') localStorage.setItem('v2board.admin.locale', lang)
    }, locale)
    for (const [id,path,marker] of screens) {
      await page.goto('about:blank')
      await page.goto('/test-admin?ui=preview#/' + path)
      const control = page.getByTestId(marker).first()
      await expect(control, id).toBeVisible()
      await expect(control, id).toBeEnabled()
      await expect(page.locator('#sidebar a[aria-current="page"]')).toHaveAttribute('href', '#/' + path)
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await expect(page.locator('html')).toHaveAttribute('dir', locale === 'fa-IR' ? 'rtl' : 'ltr')
      for (const [width,height] of [[1440,900],[768,1024],[390,844]] as const) {
        await page.setViewportSize({width,height})
        await page.evaluate(async () => {
          await document.fonts.ready
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        })
        await page.screenshot({path:'test-results/P4-' + id + '-' + locale + '-' + width + '.png',animations:'disabled'})
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
        expect.soft(overflow, id + ' @' + width).toBeLessThanOrEqual(1)
      }
    }
    expect(errors).toEqual([])
    expect(writes).toEqual([])
  })
}

test('direct P4 links ask a guest to sign in, including on refresh', async ({page}) => {
  for (const [,route] of screens) {
    await page.goto('/test-admin?ui=preview#/' + route)
    await expect(page.getByTestId('login-submit')).toBeVisible()
    await expect(page.locator('#sidebar')).toHaveCount(0)
    await page.reload()
    await expect(page.getByTestId('login-submit')).toBeVisible()
  }
})
