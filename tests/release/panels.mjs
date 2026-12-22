// Read the actual browser resources and a visible control, independently of the
// configured UI. Never put request URLs, account data or private paths in results.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const { chromium } = createRequire(new URL('../../frontend/package.json',import.meta.url))('@playwright/test')
const panels = ['admin','user']
const modes = ['legacy','preview','new']
const languages = ['en-US','fa-IR','ru-RU','zh-CN']
const choice = (mode,query) => query !== 'legacy' &&
  (mode === 'new' || mode === 'preview' && query === 'preview') ? 'rebuilt' : 'legacy'

export async function panelTrial({upgrade,compose,env,origin,evidence,ready,health,fresh}) {
  const step = upgrade.step
  const fixture = (...args) => compose('exec','-T','test-next','php','/checks/panels.php',...args)
  const inspect = () => JSON.parse(fixture('inspect'))
  const initial = inspect()
  const features = {language:true, display:true, account:fresh}
  const before = fresh ? {language:false,display:false,account:false} : features
  assert.deepEqual(initial.features,before)
  assert.equal(initial.clock,env.TRIAL_ZONE)
  assert.equal((await fetch(origin+'/',{redirect:'error'})).status,200)
  const snapshot = step('snapshot')
  if (!fresh) {
    step('activate',env.CANDIDATE)
    await ready()
    await health()
    assert.deepEqual(inspect().features,before)
  }
  const credentials = {}
  for (const [panel,i] of [['admin',0],['user',2]]) {
    const response = await fetch(origin+'/api/v1/passport/auth/login',{method:'POST',redirect:'error',
      body:new URLSearchParams({email:'sample'+i+'@example.test',password:i ? env.E2E_PASSWORD : upgrade.password()})})
    assert.equal(response.status,200)
    credentials[panel]=(await response.json()).data.auth_data
    assert(credentials[panel])
  }
  // Authentication can update login timestamps. No writes are allowed from here on.
  const baseline = inspect().ledger
  let state
  const checks = []
  const setMode = async (admin,user) => {
    step('mode',admin,user)
    await ready()
    state = inspect()
    assert.deepEqual(state.features,features)
    assert.equal(state.clock,env.TRIAL_ZONE)
    assert.equal(state.ledger,baseline)
    for (const panel of panels) {
      const current = state.panels[panel]
      assert.equal(current.mode,panel==='admin' ? admin : user)
      assert(current.verified && Object.values(current.files).every(Boolean))
    }
    console.log('Testing configured interfaces',admin,user)
  }
  const browser = await chromium.launch({channel:'chrome'})
  let label = 'start'
  const writes = []
  async function visit(panel,{query='',direct=false,reload=false,expected,block='',retry='',locale='en-US',mobile=false}={}) {
    const current = state.panels[panel]
    const target = expected ?? choice(current.mode,query)
    const address = origin+(panel==='admin'?'/test-admin':'/')+(query?'?ui='+query:'')+(direct?'#/plan':'')
    const page = await browser.newPage({serviceWorkers:'block',locale:'en-US',reducedMotion:'reduce',
      viewport:mobile?{width:390,height:844}:{width:1440,height:900}})
    page.setDefaultTimeout(9500)
    label = [panel,current.mode,query||'bare',direct?'plan':'entry',target,block,locale].join(' ')
    const failures = []
    let documents=0, blocked=0
    const base = panel==='admin'?'/assets/admin/':'/theme/default/assets/'
    const entry = '/build/v2board/'+panel+'/'
    await page.addInitScript(({token,panel,locale,origin})=>{
      if (location.origin !== origin) return
      if (token) localStorage.setItem('authorization',token)
      if (locale !== 'en-US') localStorage.setItem('v2board.'+panel+'.language.v1',locale)
    },{token:direct?credentials[panel]:null,panel,locale,origin})
    await page.route('**/*',route=>{
      const req=route.request(), url=new URL(req.url())
      if (url.origin !== origin) return route.abort()
      if (req.method()!=='GET') { writes.push(req.method()); return route.abort() }
      if (req.isNavigationRequest()) documents++
      if (block && url.pathname.startsWith('/build/v2board/'+block+'/')) {
        blocked++
        return route.abort()
      }
      return route.continue()
    })
    page.on('pageerror',()=>failures.push('pageerror'))
    page.on('response',r=>{if(r.status()>=400) failures.push('HTTP '+r.status())})
    page.on('console',m=>{ if(['warning','error'].includes(m.type())) failures.push(m.type()) })
    const verify = async (renderer,phase) => {
      const rebuilt = renderer==='rebuilt'
      const marker = rebuilt ? page.getByTestId(!direct?'login-submit':panel==='admin'?'plan-add':'user-plans')
        : page.locator(!direct?'input[type=password]':panel==='admin'?'.ant-table-tbody td':'.block-header.plan')
      await marker.first().waitFor({state:'visible'})
      await page.waitForLoadState('load')
      const result = await page.evaluate(async ({base,entry})=>{
        await document.fonts.ready
        const files = performance.getEntriesByType('resource').map(e=>new URL(e.name).pathname)
        const policy = window.settings.preferences
        return {
          legacy:files.includes(base+'umi.js'),
          entry:files.some(p=>p.startsWith(entry) && p.endsWith('.js')),
          css:files.some(p=>p.startsWith('/build/v2board/assets/') && p.endsWith('.css')),
          shared:files.some(p=>p.startsWith('/build/v2board/shared/') && p.endsWith('.js')),
          blank:!document.title.trim() || !document.querySelector('#root')?.innerText.trim(),
          overlay:!!document.querySelector('vite-error-overlay,#panel-load-error'),
          overflow:document.documentElement.scrollWidth>innerWidth+1,
          route:location.hash.split('?')[0], language:document.documentElement.lang,
          features:policy.features, enabled:policy.enabled, clock:policy.operationalTimeZone,
        }
      },{base,entry})
      assert.equal(result.legacy,!rebuilt)
      for (const name of ['entry','css','shared']) assert.equal(result[name],rebuilt,name)
      assert(!result.blank && !result.overlay && !result.overflow)
      assert.equal(result.route,direct?'#/plan':'#/login')
      assert.equal(result.language,locale)
      assert.equal(result.clock,env.TRIAL_ZONE)
      assert.deepEqual(result.features,features)
      assert.deepEqual(result.enabled.slice().sort(),languages)
      if (!block && !retry) assert.deepEqual(failures,[])
      checks.push({panel,mode:current.mode,query:query||'none',route:direct?'plan':'entry',phase,
        verified:current.verified,files:current.files,observed:result.legacy?'legacy':'rebuilt',blocked:block||undefined})
    }
    try {
      await page.goto(address,{waitUntil:'commit'})
      if (retry) {
        const button=page.locator('#panel-load-error button')
        await button.waitFor()
        assert.equal(await page.locator('#panel-load-error').getAttribute('lang'),locale)
        assert.equal(await page.locator('#panel-load-error').getAttribute('dir'),locale==='fa-IR'?'rtl':'ltr')
        assert(await page.locator('#panel-load-error [role=alert]').innerText())
        assert(await button.evaluate(el=>el===document.activeElement))
        assert.equal(documents,1)
        if (mobile) await page.screenshot({path:join(evidence,'recovery-'+panel+'.png'),animations:'disabled'})
        fixture('restore',retry)
        state=inspect()
        await Promise.all([page.waitForEvent('domcontentloaded'),button.press('Enter')])
        await verify('legacy','manual-retry')
        assert.equal(documents,2)
      } else {
        await verify(target,'open')
        assert.equal(documents,block?2:1,'Unexpected full-document navigation')
        if (block) {
          assert.equal(blocked,1)
          assert.equal(new URL(page.url()).searchParams.get('ui'),'legacy')
        }
        if (reload) {
          await page.reload()
          await verify(target,'reload')
          assert.equal(documents,2)
        }
      }
      assert.deepEqual(writes,[])
    } finally { await page.close() }
  }
  async function damage(panel,kind,check) {
    const key=panel+'-'+kind
    fixture('damage',key)
    try {
      state=inspect()
      assert.equal(state.panels[panel].files[kind],false)
      await check()
    } finally {
      fixture('restore',key)
      state=inspect()
      assert(state.panels[panel].files[kind])
    }
  }
  try {
    for (const admin of modes) for (const user of modes) {
      await setMode(admin,user)
      for (const panel of panels) {
        const mode=state.panels[panel].mode
        await visit(panel,{reload:true})
        await visit(panel,{direct:true,reload:true})
        if (mode!=='legacy') await visit(panel,{query:mode==='new'?'legacy':'preview',direct:true,reload:true})
      }
    }
    // Both panels now use the activated build. Damage one entry at a time.
    for (const panel of panels) {
      const other = panel==='user'?'admin':'user'
      for (const kind of ['entry','css']) await damage(panel,kind,async ()=>{
        assert(!state.panels[panel].verified && state.panels[other].verified)
        await visit(panel,{direct:true,expected:'legacy'})
        await visit(other,{direct:true,expected:'rebuilt'})
      })
      // Also simulate a browser losing a file after the server verified the build.
      for (const block of [panel,'assets','shared']) await visit(panel,{direct:true,block,expected:'legacy'})
    }
    await damage('user','shared',async ()=>{
      for (const panel of panels) {
        assert(!state.panels[panel].verified)
        await visit(panel,{direct:true,expected:'legacy'})
      }
    })
    for (const panel of panels) await damage(panel,'entry',async ()=>{
      for (const locale of panel==='admin'?['en-US','zh-CN']:['ru-RU','fa-IR']) {
        const retry=panel+'-legacy'
        fixture('damage',retry)
        state=inspect()
        assert(!state.panels[panel].files.legacy)
        await visit(panel,{retry,locale,mobile:['fa-IR','en-US'].includes(locale)})
      }
    })
    label='custom theme'
    step('theme','sample')
    await ready()
    const sample=await fetch(origin+'/',{redirect:'error'})
    assert.equal((await sample.text()).trim(),'custom theme survived')
    assert.deepEqual(inspect(),state,'Theme initialization changed the published panel configuration')
    await visit('admin',{direct:true,expected:'rebuilt'})
    step('theme','default')
    await ready()
    await health()
    assert.equal(step('snapshot'),snapshot)
    const final=inspect()
    assert.equal(final.ledger,baseline)
    assert.deepEqual(final.panels,state.panels)
    assert.deepEqual(writes,[])
    writeFileSync(join(evidence,'panels.json'),JSON.stringify({
      revision:env.CANDIDATE,method:env.METHOD,clock:initial.clock,fresh,before,features,
      customTheme:true,unchanged:true,writes:writes.length,checks,
    },null,2)+'\n')
    console.log('Verified',checks.length,'panel observations. No browser writes or unexpected fallback.')
  } catch (error) {
    const line=error.stack?.match(/panels\.mjs:\d+/)?.[0]
    throw Error('Panel check failed at '+label+' ('+error.name+', '+line+')')
  } finally { await browser.close() }
}
