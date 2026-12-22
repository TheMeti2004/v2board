import { test, expect } from '@playwright/test'
import { isolate, origin, signIn, state } from './session'
import { customer } from './customer'

test.beforeEach(isolate)

for (const panel of ['admin','user'] as const) {
  const admin = panel === 'admin'
  const root = admin ? '/test-admin' : '/'
  const old = admin ? '/assets/admin/umi.js' : '/theme/default/assets/umi.js'
  const legacyPlan = admin ? '.ant-table-tbody td' : '.block-header.plan'

  test('P12.3 '+panel+' waits for manual retry after both entries fail', async ({page,request}) => {
    if (admin) await signIn(request,page)
    else await customer(request,page,2)
    const writes: string[] = []
    let documents=0, rebuilt=0, legacy=0
    await page.route('**/*',route=>{
      const req=route.request()
      const url=new URL(req.url())
      if (url.origin!==origin) return route.abort()
      if (req.method()!=='GET') { writes.push(req.method()); return route.abort() }
      if (req.isNavigationRequest()) documents++
      if (url.pathname.startsWith('/build/v2board/'+(admin?'assets':'shared')+'/')) {
        rebuilt++
        return route.abort()
      }
      if (url.pathname===old && ++legacy===1) return route.abort()
      return route.continue()
    })
    await page.goto(root+'?ui=preview#/plan')
    const retry=page.getByRole('button',{name:'Retry loading the panel'})
    await expect(retry).toBeFocused()
    await expect(page.getByRole('alert')).toHaveText('The panel could not load.')
    await expect(page).toHaveURL(origin+root+'?ui=legacy#/plan')
    expect([documents,rebuilt,legacy]).toEqual([2,1,1])
    await retry.press('Enter')
    await expect(page.locator(legacyPlan).first()).toBeVisible()
    await expect(page.locator('#panel-load-error')).toHaveCount(0)
    expect([documents,rebuilt,legacy]).toEqual([3,1,2])
    expect(writes).toEqual([])
  })

  test('P12.3 '+panel+' handles a missing shared base style without auto-reloading', async ({page,request})=>{
    await state(request)
    await page.setExtraHTTPHeaders({'X-E2E-Panel-Language':'enabled'})
    await page.addInitScript(panel=>localStorage.setItem('v2board.'+panel+'.language.v1','fa-IR'),panel)
    let loads=0
    await page.route('**/assets/tables.css?*',route=>++loads===1?route.abort():route.continue())
    await page.goto(root+'?ui=legacy#/login')
    const error=page.locator('#panel-load-error')
    await expect(error).toHaveAttribute('dir','rtl')
    await expect(error.getByRole('alert')).toHaveText('پنل بارگذاری نشد.')
    expect(loads).toBe(1)
    await error.getByRole('button').click()
    await expect(page.locator('input[type=password]').first()).toBeVisible()
    expect(loads).toBe(2)
  })
}
