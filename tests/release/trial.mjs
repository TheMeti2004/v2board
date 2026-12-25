// Exercise a package and a clean Git export in temporary Compose projects.
import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { connect } from 'node:net'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { upgradeTrial } from './upgrade.mjs'
import { canaryTrial } from './canary.mjs'
import { panelTrial } from './panels.mjs'
import { profiles, p12Targets, candidate as release, stageInput } from './targets.mjs'

const { chromium, expect } = createRequire(new URL('../../frontend/package.json',import.meta.url))('@playwright/test')
const [before, after, cache82, cache85, record, output, source = 'all', rollout = 'matrix', format = 'both', fallbackRecord] = process.argv.slice(2)
const p11 = ['p11-utc', 'p11-upgrade'].includes(source)
const panels = rollout === '--panels'
const switching = rollout === '--switch'
const p12 = ['p12-utc','p12-shanghai','p12-fresh','p12-older'].includes(source)
const utc = source === 'p11-utc' || source === 'p12-utc' || source === 'p12-fresh'
if (!output || (!p11 && !p12 && !['all','fresh',...Object.keys(profiles)].includes(source)) ||
    (p11 || p12) !== !!fallbackRecord || !['both','package','git'].includes(format) ||
    ((panels || switching) && !p12) || (!panels && !switching && source === 'p12-fresh') ||
    (!switching && source === 'p12-older') ||
    (!panels && !switching && rollout !== 'matrix' && (utc || (p12 && (source !== 'p12-shanghai' || format !== 'package')) || source === 'fresh' || format === 'git' ||
      !['--canary','--rehearse-stop'].includes(rollout)))) {
  throw Error('Usage: node tests/release/trial.mjs PREVIOUS_DIR NEW_DIR OLD_CACHE NEW_CACHE TRUSTED_RECORD OUTPUT [all|fresh|p8-root|p8-php85|p11-utc|p11-upgrade|p12-utc|p12-shanghai|p12-fresh|p12-older] [matrix|--panels|--switch|--canary|--rehearse-stop] [both|package|git] [FALLBACK_RECORD]')
}
const cwd = fileURLToPath(new URL('../..',import.meta.url))
const input = mkdtempSync(join(tmpdir(),'v2board-trial-'))
// Run only one rehearsal per calendar at a time.
const port = utc ? '18081' : p11 || p12 ? '18082' : '18080'
const origin = 'http://127.0.0.1:' + port
// The controller blocks on Compose while old Nginx workers drain. Never reuse
// one of its idle sockets across generations. Browser traffic stays untouched.
const request = (path,opts={}) => fetch(origin+path,{
  ...opts,headers:{...opts.headers,Connection:'close'},
})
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
async function trial(method, old, target, install) {
  const fresh = install === 'fresh' || install === 'p11-utc' || install === 'p12-fresh'
  const previous = old.revision, candidate = target.revision
  const evidence = join(output, method+'-'+install)
  mkdirSync(evidence)
  const run = randomBytes(10).toString('hex')
  const env = {...process.env, BUNDLES: input, METHOD:method, PREVIOUS:previous, CANDIDATE:candidate,
    PHP_CACHE:resolve(old.profile === 'root' ? cache82 : cache85), NEXT_CACHE:resolve(cache85),
    TRIAL_ZONE:utc ? 'UTC' : 'Asia/Shanghai', TRIAL_P11:p11 || p12 ? '1' : '0',
    TRIAL_P12:p12 ? '1' : '0', TRIAL_PANELS:panels ? '1' : '0', TRIAL_PORT:port,
    TRIAL_SWITCH:switching ? '1' : '0', TRIAL_OLDER:source==='p12-older' ? '1' : '0',
    PREVIOUS_IMAGE:old.image, CANDIDATE_IMAGE:target.image, TRIAL_FRESH:fresh ? '1' : '0',
    E2E_RUN:run, E2E_APP_KEY:'base64:'+randomBytes(32).toString('base64'),
    E2E_PASSWORD:randomBytes(24).toString('hex'), E2E_DB_PASSWORD:randomBytes(24).toString('hex')}
  for (const key of Object.keys(env)) if (/^(COMPOSE_|APP_|DB_|MYSQL_|REDIS_)/i.test(key)) delete env[key]
  const compose = (...args) => execFileSync('docker',['compose','-p','v2board-trial-'+run,
    '--env-file','.env.example','-f','tests/release/upgrade.yaml',...args],{cwd,env,encoding:'utf8',stdio:['ignore','pipe','pipe']})
  const started = performance.now()
  const timing = {method,install,calendar:env.TRIAL_ZONE}
  const targets = {[previous]:old,[candidate]:target}
  const upgrade = upgradeTrial({compose,env,cwd,evidence,timing,fresh,targets})
  const step = upgrade.step
  let browser
  try {
    await upgrade.start()
    // A listening FPM socket alone cannot confirm a completed reload. Probe the
    // real gateway before handing traffic to the pool. Never retry a panel action.
    const ready = async (startup = false) => {
      const attempts = startup ? 90 : 30
      for (let i=0; i<attempts; i++) {
        const response = await request('/__e2e',{
          signal:AbortSignal.timeout(2000), redirect:'error',
        }).catch(error => { if (!startup) throw error })
        if (response && ![502,503,504].includes(response.status)) {
          const status = await response.json()
          if (status.trialError) throw Error(status.trialError)
          assert.equal(response.status,200)
          assert.equal(status.run,run)
          upgrade.verify(status)
          return
        }
        if (response) {
          await response.text()
          console.log('Gateway readiness probe:',response.status)
        }
        if (i%5===4 && !compose('ps','--services','--status','running').includes('test-gateway')) break
        await sleep(startup ? 600 : 100)
      }
      throw Error('Gateway did not serve the expected release')
    }
    await ready(true)
    const health = async () => {
      const data = await (await request('/api/v1/health')).json()
      assert.deepEqual(data.data.checks, {mysql:true,redis:true})
      const state = await (await request('/__e2e')).json()
      assert.equal(state.run,run)
      upgrade.verify(state)
      assert.equal(state.plans.length,3)
      assert.equal(state.users.length,8)
    }
    await health()
    if (panels) {
      await panelTrial({upgrade,compose,env,origin,evidence,ready,health,fresh})
      return
    }
    if (!switching && rollout !== 'matrix') {
      await canaryTrial({upgrade,compose,env,origin,evidence,installed:timing.installed,drill:rollout==='--rehearse-stop'})
      return
    }
    const login = await request('/api/v1/passport/auth/login',{method:'POST',redirect:'error',
      body:new URLSearchParams({email:'sample6@example.test',password:env.E2E_PASSWORD})})
    assert.equal(login.status,200)
    const session = (await login.json()).data.auth_data
    assert(session)
    upgrade.enqueue()
    upgrade.reconcile('initial')
    assert.equal((await request('/')).status,200,'first theme initialization')
    const snapshot = step('snapshot')
    const activate = async (version, key) => {
      if (key === 'upgradeMs' && !switching) upgrade.enqueue()
      const start = performance.now()
      step('activate',version)
      await ready()
      await health()
      assert.equal(step('snapshot'),snapshot)
      timing[key] = Math.round(performance.now()-start)
      const check = await request('/api/v1/user/checkLogin',{headers:{Authorization:session},redirect:'error'})
      assert.equal(check.status,200)
      assert.equal((await check.json()).data.is_login,true)
      if (key !== 'upgradeMs' || switching) upgrade.enqueue()
      upgrade.reconcile(key)
    }
    const admin = '/test-admin'
    const entry = async (base, on) => {
      const res = await request(base)
      assert.equal(res.status,200)
      const html = await res.text()
      const match = html.replaceAll('\\/','/').match(/\/build\/v2board\/(?:admin|user)\/main-[\w-]+\.js/)
      assert.equal(!!match,on,base+' expected new='+on)
      if(!on) assert.match(html,/umi\.js/)
      return match?.[0]
    }
    const mode = async (a,u) => {
      step('mode',a,u)
      await ready()
      await entry(admin,a==='new')
      await entry('/',u==='new')
    }
    await entry(admin,false)
    await entry('/',false)
    const preference = async body => {
      const result = await request('/api/v1/user/preferences', {
        method:body ? 'POST' : 'GET', redirect:'error',
        headers:{Authorization:session, Accept:'application/json','Content-Type':'application/json'},
        body:body ? JSON.stringify(body) : undefined,
      })
      assert.equal(result.status,200)
      return (await result.json()).data
    }
    let saved
    async function savePreference() {
      const {version} = await preference()
      saved = await preference({version, language:'fa-IR',display:{timeZone:'Asia/Tehran'}})
      assert.equal(saved.language,'fa-IR')
      assert.equal(saved.display.timeZone,'Asia/Tehran')
      assert.deepEqual(await preference(), saved)
    }
    const fingerprint = data => createHash('sha256').update(JSON.stringify(data)).digest('hex')
    const confirmPreference = async label => {
      const current = await preference()
      assert.deepEqual(current,saved)
      timing.preferences[label] = fingerprint(current)
    }
    if (p12) {
      // Save on the starting installation. All later comparisons are reads.
      await savePreference()
      timing.preferences = {original:fingerprint(saved)}
      timing.orders = {}
      if (switching) upgrade.backup('start')
    }
    if (!fresh) {
      step('reject')
      await health()
      await entry(admin,false)
      await entry('/',false)
      await mode('preview','preview')
      const oldJs = await entry('/?ui=preview',true)
      const oldBytes = await (await request(oldJs)).text()
      assert(oldBytes.length>10000)
      await activate(candidate,'upgradeMs')
      assert.equal(await (await request(oldJs)).text(),oldBytes)
    }
    if (p11) step('preferences')
    if (switching) {
      browser = await chromium.launch({channel:'chrome'})
      const tabs = []
      for (const [path,index] of [[admin,0],['/',2]]) {
        const page = await browser.newPage({baseURL:origin,serviceWorkers:'block'})
        tabs.push(page)
        await page.route('**/*',r=>new URL(r.request().url()).origin===origin ? r.continue() : r.abort())
        const result = await page.request.post('/api/v1/passport/auth/login',{maxRedirects:0,form:{
          email:'sample'+index+'@example.test',password:index ? env.E2E_PASSWORD : upgrade.password()}})
        assert.equal(result.status(),200)
        await page.goto('/api/v1/health')
        await page.evaluate(token=>localStorage.setItem('authorization',token),(await result.json()).data.auth_data)
      }
      timing.switches = []
      for (const [a,u] of [['legacy','legacy'],['new','legacy'],['legacy','legacy'],['legacy','new'],['new','new']]) {
        await mode(a,u)
        await health()
        for (const [index,page] of tabs.entries()) {
          const path = index ? '/#/plan' : admin+'#/plan'
          const rebuilt = (index ? u : a) === 'new'
          if (timing.switches.length) await page.reload()
          else await page.goto(path)
          const marker = rebuilt ? page.getByTestId(index ? 'user-plans' : 'plan-add')
            : page.locator(index ? '.block-header.plan' : '.ant-table-tbody td')
          await expect(marker.first()).toBeVisible()
          await expect(page).toHaveURL(origin+path)
          const files = await page.evaluate(()=>performance.getEntriesByType('resource').map(e=>new URL(e.name).pathname))
          assert.equal(files.some(f=>f.endsWith('/umi.js')),!rebuilt)
          assert.equal(files.some(f=>f.startsWith('/build/v2board/'+(index?'user':'admin')+'/main-')),rebuilt)
        }
        assert.equal(step('snapshot'),snapshot)
        const label = 'stage-'+timing.switches.length
        await confirmPreference(label)
        upgrade.enqueue()
        upgrade.reconcile(label)
        timing.switches.push({admin:a,user:u,healthy:true,revision:candidate})
      }
      await browser.close()
    } else {
      await mode('new','legacy')
      await mode('new','new')
    }
    if (p11) await savePreference()
    if (p12) await confirmPreference('upgrade')
    await entry(admin+'?ui=legacy',false)
    await entry('/?ui=legacy',false)
    await mode('legacy','new')
    await mode('new','legacy')
    await mode('new','new')
    step('theme','sample')
    await ready()
    assert.match(await (await request('/')).text(), /custom theme survived/)
    step('theme','default')
    await ready()
    const newJs = await entry('/',true)
    const newBytes = await (await request(newJs)).text()
    assert(newBytes.length>10000)
    browser=await chromium.launch({channel:'chrome'})
    const problems=[]
    async function open(sample) {
      const ctx = await browser.newContext({baseURL:origin,serviceWorkers:'block',viewport:{width:1440,height:900}})
      await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin ? r.continue() : r.abort())
      const page = await ctx.newPage()
      if (sample === null) return page
      const response = await ctx.request.post('/api/v1/passport/auth/login',{maxRedirects:0,form:{
        email:'sample'+sample+'@example.test',password:sample === 0 ? upgrade.password() : env.E2E_PASSWORD}})
      assert.equal(response.status(),200)
      const token=(await response.json()).data.auth_data
      assert(token)
      await page.goto('/api/v1/health')
      await page.evaluate(t=>localStorage.setItem('authorization',t),token)
      return page
    }
    const staff=await open(0), user=await open(4), guest=await open(null), member=await open(2)
    // Keep requests running in Chrome while synchronous Compose steps block Node.
    // A GET lost during a rotation must fail the test, even if the next one works.
    async function checkContinuity() {
      const tab = await browser.newPage({baseURL:origin,serviceWorkers:'block'})
      await tab.goto('/api/v1/health')
      await tab.evaluate(token => {
        window.samples = []
        window.running = true
        window.polling = (async () => {
          while (window.running) {
            try {
              const response = await fetch('/api/v1/user/ticket/fetch?id=1', {
                headers:{Authorization:token},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000),
              })
              const status = response.status
              if (status === 200) {
                const body = await response.json()
                if (!body.data) throw Error('Missing ticket')
              }
              window.samples.push(status)
            } catch { window.samples.push(0) }
            await new Promise(resolve => setTimeout(resolve, 10))
          }
        })()
      }, await member.evaluate(() => localStorage.authorization))
      await tab.waitForFunction(() => window.samples.length > 0)
      const counts = []
      // Include a browser-style preconnect that never submits a request.
      const idle = connect(Number(new URL(origin).port),'127.0.0.1')
      try {
        await once(idle,'connect')
        for (let i=0; i<3; i++) {
          const before = await tab.evaluate(() => window.samples.length)
          await mode('new','new')
          counts.push(await tab.evaluate(() => window.samples.length) - before)
        }
      } finally {
        idle.destroy()
      }
      const statuses = await tab.evaluate(async () => {
        window.running = false
        await window.polling
        return window.samples
      })
      await tab.close()
      assert.deepEqual(statuses.filter(status => status !== 200), [], 'Interrupted ticket reads')
      assert(counts.every(n => n > 1), 'Expected traffic during each rotation')
      timing.ticketReads = counts
    }
    await checkContinuity()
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
    // Keep an authenticated, already-rendered order tab open while switching the pool.
    await mode('new','new')
    const retained = await open(4)
    await screen(retained,order,'order-status')
    let orderDigest
    const confirmOrder = async label => {
      // Do not reload or reauthenticate this tab. The retained UI and its original
      // token must still be able to read the same order from the newly active pool.
      assert.equal(retained.url(),origin+order)
      await expect(retained.getByTestId('order-status')).toHaveAttribute('data-status','2')
      const trade = order.split('/').at(-1)
      const details = await retained.evaluate(async id => {
        const response = await fetch('/api/v1/user/order/detail?trade_no='+encodeURIComponent(id), {
          headers:{Authorization:localStorage.authorization}, redirect:'error',cache:'no-store',
        })
        if (!response.ok) throw Error('Retained tab order read failed')
        const {trade_no,status,total_amount,plan_id,period} = (await response.json()).data
        return {trade_no,status,total_amount,plan_id,period}
      },trade)
      assert.equal(details.trade_no,trade)
      assert.equal(details.status,2)
      assert.equal(details.plan_id,1)
      assert.equal(details.total_amount,500)
      assert.equal(details.period,'month_price')
      const digest = fingerprint(details)
      orderDigest ??= digest
      assert.equal(digest,orderDigest,'Order changed during release transition')
      timing.orders[label] = digest
    }
    if (p12) {
      await confirmOrder('created')
      if (switching) upgrade.backup('before-rollback')
      step('reject-rollback')
      await health()
      await confirmPreference('refused')
      await confirmOrder('refused')
    }
    await activate(previous,'rollbackMs')
    if (p12) {
      await confirmPreference('rollback')
      await confirmOrder('rollback')
    }
    assert.equal(await retained.getByTestId('order-status').getAttribute('data-status'),'2')
    const stillLoggedIn = await retained.evaluate(async () => {
      const response = await fetch('/api/v1/user/checkLogin', {headers:{Authorization:localStorage.authorization}})
      return (await response.json()).data.is_login
    })
    assert.equal(stillLoggedIn,true)
    timing.openTab = true
    if (fresh) step('reject')
    assert.equal(await (await request(newJs)).text(),newBytes)
    await entry('/',false)
    await entry(admin,false)
    await mode('preview','preview')
    step('theme','sample')
    await ready()
    assert.match(await (await request('/')).text(), /custom theme survived/)
    step('theme','default')
    await ready()
    await mode('preview','preview')
    await screen(staff,admin+'?ui=preview#/plan','plan-add')
    await screen(user,order.replace('/#','/?ui=preview#'),'order-status')
    await expect(user.getByTestId('order-status')).toHaveAttribute('data-status','2')
    const returning = await open(4)
    await screen(returning,order.replace('/#','/?ui=preview#'),'order-status')
    await expect(returning.getByTestId('order-status')).toHaveAttribute('data-status','2')
    await activate(candidate,'restoreMs')
    await mode('new','new')
    if (p12) {
      await confirmPreference('return')
      await confirmOrder('return')
      timing.preferenceRestored = true
    }
    if (p11) {
      assert.deepEqual(await preference(), saved)
      timing.preferenceRestored = true
    }
    await screen(user,order,'order-status')
    await expect(user.getByTestId('order-status')).toHaveAttribute('data-status','2')
    await screen(staff,admin+'#/plan','plan-add')
    assert.equal(step('snapshot'),snapshot)
    assert.deepEqual(problems,[])
    timing.elapsedMs = Math.round(performance.now()-started)
    writeFileSync(join(evidence,method+'.json'),JSON.stringify(timing,null,2))
    console.log(timing)
  } catch (error) {
    // Limit diagnostics to gateway failures and omit request URLs and credentials.
    const log = compose('logs','--tail=50','test-gateway')
    for (const line of log.split('\n')) {
      const failure = line.match(/\[(?:error|emerg)\] [^,]+/)
      if (failure) console.error(failure[0])
    }
    // Report exception location only. The raw log may include fixture credentials.
    const appLog = compose('logs','--tail=100','test-next','test-next-spare','test-web','test-web-spare')
    for (const line of appLog.split('\n')) {
      const location = line.match(/\b[\w]+\.php:\d+\b/)
      if (location && line.includes('.ERROR')) console.error('Application failure at',location[0])
    }
    throw error
  } finally {
    await browser?.close()
    compose('down','--timeout','5','--volumes')
  }
}
try {
  mkdirSync(output)
  const next = JSON.parse(readFileSync(record,'utf8'))
  const pair = p12 ? p12Targets(JSON.parse(readFileSync(fallbackRecord,'utf8')),next) : null
  assert.equal(execFileSync('git',['rev-parse','HEAD'],{cwd,encoding:'utf8'}).trim(),next.revision)
  if (pair) {
    assert.notEqual(resolve(before),resolve(after),'Keep P11 and P12 builds separate')
    execFileSync('git',['merge-base','--is-ancestor',pair.fallback.revision,pair.target.revision],{cwd})
  }
  const target = stageInput(pair?.target ?? release(next),after,input,cwd)
  const cases = source !== 'all' ? [source] : [...(rollout === 'matrix' ? ['fresh'] : []),...Object.keys(profiles)]
  for (const install of cases) {
    let fallback = pair?.fallback ?? profiles[install === 'fresh' ? 'p8-root' : install]
    if (p11) {
      fallback = release(JSON.parse(readFileSync(fallbackRecord,'utf8')))
      assert.notEqual(fallback.revision, target.revision)
      const base = 'f41ff8d809dc0c8d1a6ca26fedd443f62d22eccc'
      const diff = execFileSync('git',['diff','--name-only',base,fallback.revision],{cwd,encoding:'utf8'})
      assert.equal(diff.trim(), 'config/app.php', 'Expected the isolated P10 calendar backport')
    }
    const old = stageInput(fallback,before,input,cwd)
    const methods = !panels && !switching && rollout !== 'matrix' ? ['package'] : format === 'both' ? ['package','git'] : [format]
    for (const method of methods) await trial(method,old,target,install)
  }
} finally {
  if(dirname(input)===resolve(tmpdir()) && basename(input).startsWith('v2board-trial-'))
    rmSync(input,{recursive:true,force:true})
}
