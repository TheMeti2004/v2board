// Exercise a package and a clean Git export in temporary Compose projects.
import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { upgradeTrial } from './upgrade.mjs'
import { canaryTrial } from './canary.mjs'

const { chromium, expect } = createRequire(new URL('../../frontend/package.json',import.meta.url))('@playwright/test')
const [before, after, cache, output, checkout, nextCache, rollout] = process.argv.slice(2)
if (rollout && (!nextCache || !['--canary','--rehearse-stop'].includes(rollout))) throw Error('Invalid rollout mode')
if (!output) throw Error('Usage: node tests/release/trial.mjs OLD_DIR NEW_DIR COMPOSER_CACHE NEW_EVIDENCE_DIR [CHECKOUT [NEXT_CACHE]]')
const cwd = fileURLToPath(new URL('../..',import.meta.url))
const input = mkdtempSync(join(tmpdir(),'v2board-trial-'))
const origin = 'http://127.0.0.1:18080'
const adminPages = [
  ['plan','plan-add'],['login','login-submit'],['','dashboard-commission'],
  ['server/group','group-edit'],['user','user-row-actions'],['order','order-detail'],
  ['dashboard','dashboard-commission'],['notice','notice-add'],['knowledge','knowledge-add'],
  ['ticket','ticket-view'],['ticket/1','ticket-message'],['coupon','coupon-add'],
  ['giftcard','giftcard-add'],['config/system','system-app_name'],['config/theme','theme-customize'],
  ['config/payment','payment-add'],['queue','queue-stats'],['server/route','route-add'],
  ['server/manage','node-add'],
]
const userPages = [
  ['login','login-submit'],['','login-submit'],['register','register-submit'],
  ['forgetpassword','forget-submit'],['dashboard','dashboard-usage'],['profile','profile-deposit'],
  ['node','user-nodes'],['traffic','user-traffic'],['plan','user-plans'],['plan/2','user-plan-detail'],
  ['order','user-orders'],['order/E2E-COMPLETE-001','user-order-detail'],['invite','user-invite'],
  ['knowledge','user-knowledge'],['ticket','user-tickets'],['ticket/1','user-ticket-thread'],
]
function bundle(dir, overlay) {
  const name = readdirSync(dir).find(s => /^v2board-[a-f0-9]{40}\.tar\.gz$/.test(s))
  assert(name, 'Missing package')
  const id = name.slice(8,48)
  const sums = readFileSync(join(dir,'SHA256SUMS'),'utf8').trim().split(/\r?\n/)
  for (const suffix of overlay ? ['','-assets'] : ['']) {
    const file = 'v2board-'+id+suffix+'.tar.gz'
    const sha = createHash('sha256').update(readFileSync(join(dir,file))).digest('hex')
    assert(sums.includes(sha+'  '+file), 'Incorrect archive checksum')
    copyFileSync(join(dir,file),join(input,suffix ? 'assets.tar.gz' : id+'.tar.gz'))
  }
  copyFileSync(join(dir,'release.sha256'),join(input,id+'.pin'))
  return id
}

async function trial(method, previous, candidate, fresh = false) {
  const install = fresh ? 'fresh' : 'upgrade'
  const evidence = nextCache ? join(output, method+'-'+install) : output
  if (nextCache) mkdirSync(evidence)
  const run = randomBytes(10).toString('hex')
  const env = {...process.env, BUNDLES: input, PHP_CACHE:resolve(cache), METHOD:method, PREVIOUS:previous,
    CANDIDATE:candidate, E2E_RUN:run, E2E_APP_KEY:'base64:'+randomBytes(32).toString('base64'),
    E2E_PASSWORD:randomBytes(24).toString('hex'), E2E_DB_PASSWORD:randomBytes(24).toString('hex')}
  if (nextCache) env.NEXT_CACHE = resolve(nextCache)
  const files = nextCache ? ['-f','tests/release/upgrade.yaml'] : ['-f','compose.testing.yaml','-f','tests/release/compose.yaml']
  const compose = (...args) => execFileSync('docker',['compose','-p','v2board-trial-'+run,
    ...files,...args],{cwd,env,encoding:'utf8',stdio:['ignore','pipe','pipe']})
  const timing = {method}
  if (nextCache) timing.install = install
  const upgrade = nextCache && upgradeTrial({compose,env,cwd:checkout || cwd,evidence,timing,fresh})
  const step = upgrade ? upgrade.step : (...args) => compose('exec','-T','test-web','sh','/checks/step.sh',...args)
  let browser
  try {
    if (upgrade) await upgrade.start()
    else compose('up','-d','test-gateway')
    for(let i=0; i<90; i++) {
      const status = await fetch(origin+'/__e2e',{signal:AbortSignal.timeout(2000)}).then(r=>r.json()).catch(()=>null)
      if (status?.run === run) break
      if (i===89 || (i%5===4 && !compose('ps','--services','--status','running').includes('test-gateway'))) {
        throw Error('Trial did not start. '+compose('logs','--tail=8','test-gateway','test-web',...(upgrade ? ['test-next'] : [])))
      }
      await sleep(600)
    }
    const health = async () => {
      const data = await (await fetch(origin+'/api/v1/health')).json()
      assert.deepEqual(data.data.checks, {mysql:true,redis:true})
      const state = await (await fetch(origin+'/__e2e')).json()
      assert.equal(state.run,run)
      upgrade?.verify(state)
      assert.equal(state.plans.length,3)
      assert.equal(state.users.length,8)
    }
    await health()
    if (rollout) {
      await canaryTrial({upgrade,compose,env,origin,evidence,drill:rollout==='--rehearse-stop'})
      return
    }
    let session
    if (upgrade) {
      const login = await fetch(origin+'/api/v1/passport/auth/login',{method:'POST',redirect:'error',
        body:new URLSearchParams({email:'sample6@example.test',password:env.E2E_PASSWORD})})
      assert.equal(login.status,200)
      session = (await login.json()).data.auth_data
      assert(session)
      upgrade.enqueue()
      upgrade.reconcile('initial')
    }
    assert.equal((await fetch(origin+'/')).status,200,'first theme initialization')
    const snapshot = step('snapshot')
    const activate = async (version, key) => {
      if (key === 'upgradeMs') upgrade?.enqueue()
      const start = performance.now()
      step('activate',version)
      await health()
      assert.equal(step('snapshot'),snapshot)
      timing[key] = Math.round(performance.now()-start)
      if (upgrade) {
        const check = await fetch(origin+'/api/v1/user/checkLogin',{headers:{Authorization:session},redirect:'error'})
        assert.equal(check.status,200)
        assert.equal((await check.json()).data.is_login,true)
        if (key !== 'upgradeMs') upgrade.enqueue()
        upgrade.reconcile(key)
      }
    }
    const admin = '/test-admin'
    const entry = async (base, on) => {
      const res = await fetch(origin+base)
      assert.equal(res.status,200)
      const html = await res.text()
      const match = html.replaceAll('\\/','/').match(/\/build\/v2board\/(?:admin|user)\/main-[\w-]+\.js/)
      assert.equal(!!match,on,base+' expected new='+on)
      if(!on) assert.match(html,/umi\.js/)
      return match?.[0]
    }
    const mode = async (a,u) => {
      step('mode',a,u)
      await entry(admin,a==='new')
      await entry('/',u==='new')
    }
    await entry(admin,false)
    await entry('/',false)
    if (!fresh) {
      if (!upgrade && method==='git') await activate(previous,'firstRollbackMs')
      step('reject')
      await health()
      await entry(admin,false)
      await entry('/',false)
      await mode('preview','preview')
      const oldJs = await entry('/?ui=preview',true)
      const oldBytes = await (await fetch(origin+oldJs)).text()
      assert(oldBytes.length>10000)
      await activate(candidate,'upgradeMs')
      assert.equal(await (await fetch(origin+oldJs)).text(),oldBytes)
    }
    await mode('new','legacy')
    await mode('new','new')
    await entry(admin+'?ui=legacy',false)
    await entry('/?ui=legacy',false)
    await mode('legacy','new')
    await mode('new','legacy')
    await mode('new','new')
    step('theme','sample')
    assert.match(await (await fetch(origin+'/')).text(), /custom theme survived/)
    step('theme','default')
    const newJs = await entry('/',true)
    const newBytes = await (await fetch(origin+newJs)).text()
    assert(newBytes.length>10000)
    browser=await chromium.launch({channel:'chrome'})
    const problems=[]
    async function open(sample) {
      const ctx = await browser.newContext({baseURL:origin,serviceWorkers:'block',viewport:{width:1440,height:900}})
      await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin ? r.continue() : r.abort())
      const page = await ctx.newPage()
      if (sample === null) return page
      const response = await ctx.request.post('/api/v1/passport/auth/login',{maxRedirects:0,form:{
        email:'sample'+sample+'@example.test',password:env.E2E_PASSWORD}})
      assert.equal(response.status(),200)
      const token=(await response.json()).data.auth_data
      assert(token)
      await page.goto('/api/v1/health')
      await page.evaluate(t=>localStorage.setItem('authorization',t),token)
      return page
    }
    const staff=await open(0), user=await open(4), guest=await open(null), member=await open(2)
    for (const page of [staff,user,guest,member]) {
      page.on('response',res=>{
        if (res.status() >= 400) problems.push(res.status()+' '+new URL(res.url()).pathname)
      })
      page.on('console',m=>{ if(['warning','error'].includes(m.type())) problems.push(m.type()+': '+m.text().slice(0,100)) })
      page.on('pageerror',e=>problems.push(e.name))
      page.on('request',req=>{
        if(/\/(?:vendors\.async|components\.async|umi|i18n|i18n\/[\w-]+)\.js$/.test(new URL(req.url()).pathname))
          problems.push('unexpected legacy JS')
      })
    }
    const screen = async (page,path,marker,picture) => {
      await page.goto('about:blank')
      await page.goto(path)
      await expect(page.getByTestId(marker).first(),marker).toBeVisible()
      const redirect = path.endsWith('#/') ? (path.startsWith(admin) ? 'dashboard' : 'login') : ''
      await expect(page).toHaveURL(origin+path+redirect)
      await expect(page).toHaveTitle(/\S+/)
      await expect(page.locator('vite-error-overlay')).toHaveCount(0)
      await page.evaluate(()=>document.fonts.ready)
      assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1))
      if (picture) await page.screenshot({path:join(evidence,method+'-'+picture+'.png'),animations:'disabled'})
    }
    for (const [index,[path,marker]] of adminPages.entries()) {
      await screen(index===1 ? guest : staff,admin+'#/'+path,marker,'A'+String(index+1).padStart(2,'0'))
    }
    for (const [index,[path,marker]] of userPages.entries()) {
      await screen(index<4 ? guest : member,'/#/'+path,marker,'U'+String(index+1).padStart(2,'0'))
    }
    timing.routes = adminPages.length+userPages.length
    assert.deepEqual(problems,[])

    // The local preview and an activated release use different admin mode gates.
    // Exercise the real filtered selection in new mode without applying a ban.
    await screen(staff,admin+'#/user','user-row-actions')
    await staff.getByTestId('user-filters').click()
    await staff.locator('#record-filters button.w-100').click()
    await staff.locator('#filter-0-key').selectOption('email')
    await staff.locator('#filter-0-condition').selectOption('模糊')
    await staff.locator('#filter-0-value').fill('sample2@example.test')
    await staff.locator('button[form="record-filters"]').click()
    await expect(staff.locator('tbody tr')).toHaveCount(1)
    await expect(staff.locator('tbody tr')).toContainText('sample2@example.test')
    const filteredUsers = staff.url()
    assert.match(new URL(filteredUsers).hash, /^#\/user\?view=[\w-]+$/)
    await staff.getByTestId('user-actions').click()
    const selection = staff.waitForResponse(r=>r.url().endsWith('/user/previewScope'))
    await staff.getByTestId('user-ban').click()
    const result = await selection
    assert.equal(result.status(),200)
    assert.equal((await result.json()).data.total,1)
    await expect(staff.getByTestId('confirm-accept')).toBeEnabled()
    await expect(staff).toHaveURL(filteredUsers)
    await expect(staff.locator('vite-error-overlay')).toHaveCount(0)
    await staff.screenshot({path:join(evidence,method+'-bulk.png'),animations:'disabled'})
    await staff.getByTestId('confirm-cancel').click()
    await expect(staff.getByTestId('confirm-accept')).toBeHidden()
    assert.deepEqual(problems,[])

    await screen(staff,admin+'#/plan','plan-add')
    await expect(staff.getByText('Demo Basic',{exact:true}).first()).toBeVisible()
    await user.setViewportSize({width:390,height:844})
    await screen(user,'/#/plan','user-plans','plans')
    await user.getByTestId('plan-1').getByRole('link').click()
    await expect(user.getByTestId('plan-submit')).toBeEnabled()
    await user.getByTestId('plan-submit').click()
    await expect(user.getByTestId('order-status')).toHaveAttribute('data-status','0')
    const order = user.url().slice(origin.length)
    assert.match(order,/^\/#\/order\/[\w-]+$/)
    await user.getByTestId('order-cancel').click()
    await user.getByTestId('order-cancel-confirm').click()
    await expect(user.getByTestId('order-status')).toHaveAttribute('data-status','2')
    assert.deepEqual(problems,[])
    for (const page of [staff,user]) {
      page.removeAllListeners('request')
      page.removeAllListeners('response')
      page.removeAllListeners('console')
    }
    await mode('legacy','new')
    await staff.reload()
    await expect(staff.locator('tbody').getByText('Demo Basic',{exact:true}).first()).toBeVisible()
    await screen(user,order,'order-status')
    await mode('new','legacy')
    await screen(staff,admin+'#/plan','plan-add')
    await user.goto('/#/plan')
    await expect(user.locator('.block-header.plan').first()).toBeVisible()
    await activate(previous,'rollbackMs')
    if (fresh) step('reject')
    assert.equal(await (await fetch(origin+newJs)).text(),newBytes)
    await entry('/',false)
    await entry(admin,false)
    await mode('preview','preview')
    await screen(staff,admin+'?ui=preview#/plan','plan-add')
    await screen(user,order.replace('/#','/?ui=preview#'),'order-status')
    await expect(user.getByTestId('order-status')).toHaveAttribute('data-status','2')
    const returning = await open(4)
    await screen(returning,order.replace('/#','/?ui=preview#'),'order-status')
    await expect(returning.getByTestId('order-status')).toHaveAttribute('data-status','2')
    await activate(candidate,'restoreMs')
    await mode('new','new')
    await screen(user,order,'order-status')
    await expect(user.getByTestId('order-status')).toHaveAttribute('data-status','2')
    await screen(staff,admin+'#/plan','plan-add')
    assert.equal(step('snapshot'),snapshot)
    assert.deepEqual(problems,[])
    writeFileSync(join(evidence,method+'.json'),JSON.stringify(timing,null,2))
    console.log(timing)
  } finally {
    await browser?.close()
    compose('down','--timeout','3',...(upgrade ? ['--volumes'] : []))
  }
}
try {
  const previous = bundle(before,false), candidate = bundle(after,true)
  assert.notEqual(previous,candidate)
  mkdirSync(output)
  execFileSync('git',['-c','core.autocrlf=false','-c','core.eol=lf','archive','--format=tar','--output='+join(input,'source.tar'),candidate],{cwd:checkout || cwd})
  for (const method of rollout ? ['package'] : ['package','git']) {
    await trial(method,previous,candidate)
    if (nextCache && !rollout) await trial(method,previous,candidate,true)
  }
} finally {
  if(dirname(input)===resolve(tmpdir()) && basename(input).startsWith('v2board-trial-'))
    rmSync(input,{recursive:true,force:true})
}
