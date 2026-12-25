import { createRequire } from 'node:module'
import { join } from 'node:path'
import { appendFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const { chromium, expect } = createRequire(new URL('../../frontend/package.json',import.meta.url))('@playwright/test')
export const origin = 'http://127.0.0.1:18080'
const method = {timeZone:'Asia/Tehran',dateFormat:'DMY',hourCycle:'h23'}

// Credentials are ephemeral. Refuse to authenticate until the loopback E2E nonce matches.
export async function prepareAccounts(run,password,personal){
  const read = async (path,options={})=>{
    const response=await fetch(origin+path,{...options,redirect:'error',signal:AbortSignal.timeout(15000)})
    assert.equal(response.status,200,'Unexpected fixture HTTP status '+response.status)
    return response.json()
  }
  assert.ok(run && (await read('/__e2e')).run===run,'Wrong E2E project')
  const accounts={}
  for (const [panel,i] of [['admin',0],['user',2]]) {
    const {data}=await read('/api/v1/passport/auth/login',{
      method:'POST',body:new URLSearchParams({email:'sample'+i+'@example.test',password}),
    })
    assert.ok(typeof data.auth_data==='string' && data.auth_data.length>0)
    accounts[panel]=data.auth_data
    if(personal){
      const path='/api/v1/'+(panel==='admin'?'test-admin':'user')+'/preferences'
      const headers={Authorization:data.auth_data,'Content-Type':'application/json'}
      const {version}=(await read(path,{headers})).data
      const language=panel==='user'?'fa-IR':'ru-RU'
      await read(path,{method:'POST',headers,body:JSON.stringify({version,language,display:method})})
      const saved=(await read(path,{headers})).data
      assert.equal(saved.language,language)
      assert.equal(saved.display.timeZone,method.timeZone)
    }
  }
  return accounts
}

// A marker in the loaded application, not just HTTP 200 or the outer layout.
const cases = [
  ['admin','login','login','login-submit','input[type=password]'],
  ['user','login','login','login-submit','input[type=password]'],
  ['admin','dashboard','dashboard','dashboard-commission','.v2board-stats-bar'],
  ['user','dashboard','dashboard','dashboard-usage','.progress'],
  ['user','purchase','plan/2','user-plan-detail','.v2board-select'],
  ['user','payment','order/BASELINE-PENDING','order-checkout','#cashier'],
  ['user','profile','profile','profile-deposit','input[type=password]'],
  ['admin','settings','config/system','system-app_name','.form-control'],
  ['admin','users','user','user-row-actions','tbody td'],
]
async function cancelPreview(page){
  const control=id=>page.getByTestId(id)
  await control('user-filters').click()
  await page.locator('#record-filters button.w-100').click()
  await page.locator('#filter-0-key').selectOption('email')
  await page.locator('#filter-0-condition').selectOption('模糊')
  await page.locator('#filter-0-value').fill('sample2@example.test')
  await page.locator('button[form="record-filters"]').click()
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await expect(page.locator('tbody')).toContainText('sample2@example.test')
  await control('user-actions').click()
  const scope=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/user/previewScope'))
  await control('user-ban').click()
  assert.equal((await (await scope).json()).data.total,1)
  await expect(control('confirm-accept')).toBeEnabled()
  await control('confirm-cancel').click()
  await expect(control('confirm-dialog')).toBeHidden()
}

async function cancelLegacy(page) {
  // The seeded referrer has a single invited user, the same member targeted in Preview.
  const table=page.locator('.ant-table-body tbody').first()
  const referrer=table.locator('tr').filter({hasText:'sample1@example.test'}).first()
  const position=await referrer.evaluate(el=>el.sectionRowIndex)
  const fixed=page.locator('.ant-table-fixed-right .ant-table-tbody tr').nth(position)
  const source=await fixed.isVisible()?fixed:referrer
  await source.locator('.ant-dropdown-trigger').first().click()
  await page.locator('.ant-dropdown:visible .anticon-usergroup-add').first().click()
  await expect(table.locator('tr')).toHaveCount(1)
  await expect(table).toContainText('sample2@example.test')
  await page.locator('.v2board-table-action .anticon-select').first().hover()
  await page.locator('.ant-dropdown:visible .anticon-stop').first().click()
  const modal=page.locator('.ant-modal-confirm:visible').first()
  await modal.waitFor()
  await modal.locator('.ant-modal-confirm-btns button:not(.ant-btn-primary)').first().click()
  await expect(modal).toBeHidden()
}

async function sample(browser,options,route,ui,index){
  const [panel,name,path,marker,legacy]=route
  const {accounts,personal,dir}=options
  const preview=ui==='preview'
  const context=await browser.newContext({locale:'en-US',timezoneId:'UTC',serviceWorkers:'block',
    viewport:{width:1440,height:900},reducedMotion:'reduce'})
  const page=await context.newPage()
  page.setDefaultTimeout(11000)
  const bundles=new Set(), failures=[], notices=[], writes=[]
  const row={panel,name,ui,index,failures,notices,writes}
  const address=origin+(panel==='admin'?'/test-admin':'/')+(preview?'?ui=preview':'')+'#/'+path
  try {
    await context.route('**/*',route=>{
      const r=route.request(), url=new URL(r.url())
      if(url.origin!==origin) return route.abort()
      if(r.method()!=='GET' && /\/user\/(bulk\/|ban$|allDel$|sendMail$|order\/(checkout|save|cancel))/.test(url.pathname)){
        writes.push('unexpected mutation')
        return route.abort()
      }
      return route.continue()
    })
    if(name!=='login') await page.addInitScript(({token,site})=>{
      if(location.origin===site) localStorage.setItem('authorization',token)
    },{token:accounts[panel],site:origin})
    page.on('console',m=>{if(['warning','error'].includes(m.type()))notices.push(m.type())})
    page.on('pageerror',()=>notices.push('uncaught'))
    page.on('requestfailed',r=>failures.push(r.resourceType()+' network'))
    page.on('response',r=>{
      const p=new URL(r.url()).pathname
      if(r.status()>=400) failures.push(r.request().resourceType()+' '+r.status())
      if(p.endsWith('/umi.js')) bundles.add('legacy')
      if(p.startsWith('/build/v2board/')&&p.endsWith('.js')) bundles.add('preview')
    })
    const response=await page.goto(address,{waitUntil:'domcontentloaded'})
    assert.equal(response?.status(),200)
    const ready=preview?page.getByTestId(marker).first():page.locator(legacy).first()
    await ready.waitFor({state:'visible'})
    if(panel==='admin' && name==='dashboard'){
      if(preview) await expect(page.locator('#orderChart [role="status"]')).toHaveCount(0)
      else {
        await expect(page.locator('#orderChart svg')).toBeVisible()
        await expect(page.locator('[id$="RankChart"][_echarts_instance_]')).toHaveCount(4)
      }
    }
    if(name==='payment') await expect(page.locator('body')).toContainText('Offline Demo')
    if(name==='purchase') await expect(page.locator('body')).toContainText('Demo Premium')
    if(name==='users') await expect(page.locator('tbody').filter({hasText:'sample2@example.test'}).first()).toBeVisible()
    if(name==='settings') await expect(page.locator('#main-container input').first()).toHaveValue('V2Board')
    await page.waitForLoadState('load')
    const metrics=await page.evaluate(async ()=>{
      await document.fonts.ready
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      const resources=performance.getEntriesByType('resource')
      const bytes=ext=>resources.filter(r=>new URL(r.name).pathname.endsWith(ext)).reduce((n,r)=>n+r.encodedBodySize,0)
      const html=document.documentElement
      return {readyMs:Math.round(performance.now()),jsBytes:bytes('.js'),cssBytes:bytes('.css'),
        lang:html.lang,dir:html.dir,calendar:window.settings.preferences.operationalTimeZone,
        display:window.panelPreferences?.display()?.timeZone??null,blank:!document.body.innerText.trim(),
        overlay:!!document.querySelector('vite-error-overlay,#webpack-dev-server-client-overlay'),
        overflow:Math.max(0,html.scrollWidth-innerWidth-1),title:!!document.title.trim()}
    })
    Object.assign(row,metrics,{bundle:[...bundles].join('+'),sameRoute:page.url()===address})
    assert.equal(row.bundle,ui)
    assert.ok(row.sameRoute && row.title && !row.blank && !row.overlay && row.jsBytes>0 && row.cssBytes>0)
    assert.equal(row.calendar,['fresh','p11-utc'].includes(options.profile)?'UTC':'Asia/Shanghai')
    const signed=personal && name!=='login'
    assert.equal(row.lang,signed?(panel==='admin'?'ru-RU':'fa-IR'):'en-US')
    assert.equal(row.dir,row.lang==='fa-IR'?'rtl':'ltr')
    if(signed) assert.equal(row.display,method.timeZone)
    if(name==='login'){
      if(panel==='user' && !preview){
        await page.locator('.v2board-login-i18n-btn').click()
        await page.locator('.ant-dropdown-menu-item').first().waitFor()
        row.languages=await page.locator('.ant-dropdown-menu-item').count()
        await page.keyboard.press('Escape')
      }else row.languages=await page.locator(panel==='admin'?'.admin-language select option':'[data-testid=user-language] option').count()
      assert(row.languages>0)
      if(personal) assert.equal(row.languages,4)
    }
    if(name==='users') {
      const start=performance.now()
      if(preview) await cancelPreview(page)
      else await cancelLegacy(page)
      row.cancel='dismissed'
      row.filterAndCancelMs=Math.round(performance.now()-start)
    }
    if(index===1 && (name==='login'||name==='purchase'))
      await page.screenshot({path:join(dir,panel+'-'+name+'-'+ui+'.png'),animations:'disabled'})
    assert.equal(writes.length,0)
    assert(!notices.includes('uncaught'))
    return row
  } catch(e) {
    if (name==='users' || name==='payment') {
      console.error('visible control classes',await page.locator('#cashier button:visible,.ant-table-body tbody tr:first-child .ant-dropdown-trigger,.ant-dropdown:visible i,.v2board-table-action button:visible,.ant-modal:visible button:visible').evaluateAll(nodes=>nodes.map(n=>n.className+' '+(n.querySelector('i')?.className||''))))
    }
    const msg=String(e.message).split('\n').slice(0,5).join(' ').slice(0,350)
    console.error(options.profile,panel,name,ui,index,msg,JSON.stringify(row))
    throw Error('Baseline check failed: '+[options.profile,panel,name,ui,index].join(' '))
  } finally {
    page.removeAllListeners('requestfailed')
    await context.close()
  }
}
export async function measure(options){
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']})
  try {
    const {dir}=options
    writeFileSync(join(dir,'browser.txt'),browser.version()+'\n')
    for(let i=1;i<=5;i++){
      for(const route of cases){
        for(const ui of i%2 ? ['legacy','preview'] : ['preview','legacy']){
          const row=await sample(browser,options,route,ui,i)
          appendFileSync(join(dir,'samples.jsonl'),JSON.stringify(row)+'\n')
        }
      }
      console.log(options.profile,'completed round',i)
    }
  } finally {await browser.close()}
}
