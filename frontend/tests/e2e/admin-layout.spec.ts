import { expect, test } from '@playwright/test'
import { isolate, signIn, state } from './session'

const screens = [
  ['A02','login','login-submit'],['A03','','dashboard-commission'],
  ['A04','server/group','group-edit'],['A05','user','user-row-actions'],
  ['A06','order','order-detail'],['A07','dashboard','dashboard-commission'],
  ['A08','notice','notice-add'],['A09','knowledge','knowledge-add'],
  ['A10','ticket','ticket-view'],['A11','ticket/1','ticket-message'],
] as const

test.beforeEach(isolate)
for(const locale of ['en-US','fa-IR','zh-CN']){
  test('P3 layouts, focus and table overflow for '+locale,async ({page,request})=>{
    test.setTimeout(80000)
    await state(request)
    await page.context().addInitScript(lang=>{
      if (location.origin === 'http://127.0.0.1:18080') localStorage.setItem('v2board.admin.locale',lang)
    },locale)
    const errors:string[]=[]
    page.on('pageerror',err=>errors.push(err.name))
    for(const [id,path,marker] of screens){
      if(id==='A03') await signIn(request,page)
      await page.goto('about:blank')
      await page.goto('/test-admin?ui=preview#/'+path)
      const control=page.getByTestId(marker).first()
      await expect(control, id).toBeVisible()
      await expect(control, id).toBeEnabled()
      await expect(page.locator('html')).toHaveAttribute('lang',locale)
      await expect(page.locator('html')).toHaveAttribute('dir',locale==='fa-IR'?'rtl':'ltr')
      if (id==='A07' || id==='A03') await expect(page.locator('#orderChart [role=status]')).toHaveCount(0)
      for (const [width,height] of [[1440,900],[768,1024],[390,844]] as const) {
        await page.setViewportSize({width,height})
        await page.evaluate(async () => {
          await document.fonts.ready
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
        })
        await page.screenshot({path:'test-results/P3-'+id+'-'+locale+'-'+width+'.png',caret:'hide',animations:'disabled'})
        const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
        if (overflow > 1) {
          const outliers = await page.evaluate(() => Array.from(document.querySelectorAll('main *'))
            .filter(node => node.getBoundingClientRect().width > innerWidth)
            .slice(0,8).map(node => node.className))
          expect.soft(overflow,id+' @'+width+' '+outliers.join('|')).toBeLessThanOrEqual(1)
        }
      }
      if(id==='A02'){
        await page.locator('input[name=email]').focus()
        await page.keyboard.press('Tab')
        await expect(page.locator('input[name=password]')).toBeFocused()
      }
    }
    expect(errors).toEqual([])
  })
}
