// Smoke traffic only. No production host, credentials or real mail transport.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const stages = [0,5,25,50,100]
const pool = (cohort, percent) => cohort <= percent/5 ? 'candidate_php' : 'previous_php'

export function assess(row, baseline, index) {
  assert.equal(row.percent, stages[index])
  assert.equal(row.requests, 100)
  assert.equal(row.candidate, row.percent)
  assert.equal(row.unexpected, 0)
  assert.equal(row.logins, 20)
  assert.equal(row.ledger.emails, index+1)
  assert.equal(row.ledger.wallet, (index+1)*500)
  assert.equal(row.ledger.paid, 1000+row.ledger.wallet)
  assert.equal(row.ledger.pending, 700)
  assert.equal(row.ledger.cancelled, 0)
  for(const name of ['order_handle','send_email']) {
    const ms = row.ledger.waitMs[name]
    const reference = baseline.ledger.waitMs[name]
    // Includes a cold Horizon start on a development laptop.
    assert(Number.isFinite(ms) && ms >= 0 && ms < 30000 && ms <= Math.max(5000,3*reference),
      'Queue wait exceeded local budget for '+name)
  }
}

export async function canaryTrial({upgrade,compose,env,origin,evidence,installed,drill}) {
  assert.equal(origin,env.TRIAL_P11 === '1' ? 'http://127.0.0.1:18082' : 'http://127.0.0.1:18080')
  const rows = []
  const sessions = new Map()
  const file = join(evidence,'canary.json')
  let injected, restored
  const report = result => writeFileSync(file,JSON.stringify({
    previous:env.PREVIOUS,candidate:env.CANDIDATE,installed,result,rows,restored,
  },null,2))
  const request = (cohort,path,opts={}) => fetch(origin+path,{
    ...opts,redirect:'error',signal:AbortSignal.timeout(10000),
    headers:{...opts.headers,'X-Trial-Cohort':String(cohort),Connection:'close'},
  })

  async function route(percent) {
    assert(stages.includes(percent))
    // Only the synthetic cohorts are routed. No request chooses a filesystem path.
    const rules = Array.from({length:20},(_,i)=>{
      const rev = i < percent/5 ? env.CANDIDATE : env.PREVIOUS
      assert.match(rev,/^[0-9a-f]{40}$/)
      return (i+1)+' releases/'+rev+';'
    })
    // Unknown cohorts stay on the baseline until the final step.
    rules.push('~^ releases/'+(percent===100 ? env.CANDIDATE : env.PREVIOUS)+';')
    compose('exec','-T','test-gateway','sh','-ec',
      'echo "$1" > /tmp/v2board-cohorts-test.inc && nginx -t && nginx -s reload','trial',rules.join('\n'))
    // A graceful Nginx reload can still serve the preceding map for a moment.
    for(let i=0;i<50;i++) {
      const probe = Math.max(1,percent/5)
      const res = await request(probe,'/__e2e')
      const status = await res.json()
      assert.equal(status.run,env.E2E_RUN)
      if (res.headers.get('x-trial-pool')===pool(probe,percent) &&
        status.revision===(percent ? env.CANDIDATE : env.PREVIOUS)) {
        const unknown = await request(21,'/__e2e')
        assert.equal((await unknown.json()).revision,percent===100 ? env.CANDIDATE : env.PREVIOUS)
        return
      }
      await sleep(100)
    }
    throw Error('Nginx did not load the requested cohort map')
  }

  async function measure(percent) {
    const row = {percent,requests:0,candidate:0,logins:0,unexpected:0}
    const durations = []
    for(let c=1;c<=20;c++) {
      async function checked(path, opts={}, expected=200) {
        const res = await request(c,path,opts)
        row.requests++
        if(res.status!==expected) row.unexpected++
        assert.equal(res.status,expected,'Unexpected status for '+path)
        const served = res.headers.get('x-trial-pool')
        assert.equal(served,pool(c,percent))
        if(served==='candidate_php') row.candidate++
        return res
      }
      const admin = c%2===0
      const start = performance.now()
      const login = await checked('/api/v1/passport/auth/login',{method:'POST',
        body:new URLSearchParams({email:admin?'sample0@example.test':'sample3@example.test',password:env.E2E_PASSWORD})})
      const {auth_data:token} = (await login.json()).data
      assert(token)
      durations.push(Math.round(performance.now()-start))
      row.logins++
      // Check the fresh login as well as the initial P8 session.
      const current = await checked('/api/v1/user/checkLogin',{headers:{Authorization:token}})
      assert.equal((await current.json()).data.is_login,true)
      if (!sessions.has(c)) sessions.set(c,token)
      const plans = await checked('/api/v1/test-admin/plan/fetch',
        {headers:{Authorization:sessions.get(c)}},admin ? 200 : 403)
      if (admin) assert.equal((await plans.json()).data.length,3)
      else await plans.text()
      const previous = await checked('/api/v1/user/checkLogin',{headers:{Authorization:sessions.get(c)}})
      const identity = (await previous.json()).data
      assert.equal(identity.is_login,true)
      assert.equal(!!identity.is_admin,admin)
      const html = await (await checked(admin ? '/test-admin' : '/')).text()
      assert.match(html,/umi\.js/)
      assert.doesNotMatch(html,/build\/v2board\//)
    }
    row.loginP95Ms = durations.sort((a,b)=>a-b)[18]
    for (const cohort of percent > 0 && percent < 100 ? [1,20] : [1]) {
      const response = await request(cohort,'/api/v1/health')
      assert.equal(response.status,200)
      assert.equal(response.headers.get('x-trial-pool'),pool(cohort,percent))
      assert.deepEqual((await response.json()).data.checks,{mysql:true,redis:true})
    }
    row.healthy = true
    upgrade.enqueue(true)
    row.ledger = upgrade.reconcile('traffic-'+percent,true)
    return row
  }

  try {
    assert.equal((await request(1,'/')).status,200)
    const snapshot = upgrade.step('snapshot')
    for(const [index,percent] of stages.entries()) {
      if(percent===5) upgrade.step('activate',env.CANDIDATE)
      await route(percent)
      upgrade.verify(await (await request(percent ? 1 : 21,'/__e2e')).json())
      const row = await measure(percent)
      assert.equal(upgrade.step('snapshot'),snapshot)
      rows.push(row)
      if(drill && percent===5) {
        // Only change the copy supplied to the gate. Preserve the observed ledger.
        assess(row,rows[0],index)
        try { assess({...row, ledger:{...row.ledger,wallet:row.ledger.wallet+1}},rows[0],index) }
        catch(error) { injected=error; throw error }
        throw Error('Missed injected financial discrepancy')
      }
      assess(row,rows[0],index)
      console.log('Accepted',percent+'%',row.logins,'logins',row.unexpected,'unexpected statuses')
      report('in progress')
    }
    assert(!drill)
    report('passed')
  } catch(error) {
    await route(0)
    const current = compose('exec','-T','test-web','readlink','/site/current').trim()
    if(current!=='/site/releases/'+env.PREVIOUS) upgrade.step('activate',env.PREVIOUS)
    assert.equal(compose('exec','-T','test-web','readlink','/site/current').trim(),'/site/releases/'+env.PREVIOUS)
    for(let c=1;c<=20;c++) {
      const health = await request(c,'/api/v1/health')
      assert.equal(health.headers.get('x-trial-pool'),'previous_php')
      assert.deepEqual((await health.json()).data.checks,{mysql:true,redis:true})
      if(sessions.has(c)) {
        const restored = await request(c,'/api/v1/user/checkLogin',{headers:{Authorization:sessions.get(c)}})
        assert.equal(restored.status,200)
        assert.equal(restored.headers.get('x-trial-pool'),'previous_php')
        assert.equal((await restored.json()).data.is_login,true)
      }
    }
    if(injected && error===injected) {
      assert.equal(sessions.size,20)
      upgrade.verify(await (await request(1,'/__e2e')).json())
      assert.equal(compose('exec','-T','test-web','php','/checks/ledger.php','restored',String(rows.length)).trim(),'restored')
      restored = {sessions:sessions.size,ledger:true,revision:env.PREVIOUS}
      report('injected discrepancy stopped at 5%, rollback verified')
      console.log('Stopped and restored all 20 cohorts after simulated discrepancy')
      return
    }
    report('stopped and rolled back')
    throw error
  }
}
