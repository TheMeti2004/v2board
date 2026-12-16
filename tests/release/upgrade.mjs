// Cross-runtime rehearsal. Never mount the working installation or its .env.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

// Both P7 and P8 use the same schema. Also exercise the last historical SQL
// change against its actual parent, never the entire cumulative update file.
function schema(cwd, env, fresh) {
  const parent = '2f2182d1da8cf555ed19c6f29aaca49008f968c1'
  const sql = (rev, name) => execFileSync('git',['show',rev+':database/'+name+'.sql'],{cwd,encoding:'utf8'})
  const install = sql(env.CANDIDATE,'install')
  assert.equal(install,sql(env.PREVIOUS,'install'))
  const dir = join(env.BUNDLES, 'schema')
  mkdirSync(dir, {recursive:true})
  const file = join(dir,'01-install.sql')
  writeFileSync(file, fresh ? install : sql(parent,'install'))
  const update = sql(env.CANDIDATE,'update')
  const before = sql(parent,'update')
  assert(update.startsWith(before))
  const delta = update.slice(before.length).trim()
  assert.match(delta, /^ALTER TABLE .v2_server_v2node.\s+ADD .trusted_x_forwarded_for. [^;]+;$/)
  writeFileSync(join(dir,'02-delta.sql'), fresh ? '-- Fresh schema\n' : delta+'\n')
}

export function upgradeTrial({compose, env, cwd, evidence, timing, fresh}) {
  const next = env.CANDIDATE, old = env.PREVIOUS
  let active = fresh ? next : old
  const pool = rev => rev === next ? 'test-next' : 'test-web'
  const run = (rev,...args) => compose('exec','-T',pool(rev),...args)
  const step = (action,...args) => {
    const rev = action === 'activate' ? args[0] : action === 'reject' ? next : active
    const result = run(rev,'sh','/checks/step.sh',action,...args)
    if (action === 'activate') active = rev
    if (['activate','mode','theme'].includes(action)) {
      // Only signal the FPM master of this throwaway pool, wait for replacement workers.
      run(rev,'sh','/checks/reload.sh')
    }
    return result
  }
  const packages = {}
  timing.ledger = []
  return {
    step,
    async start() {
      schema(cwd,env,fresh)
      compose('up','-d','test-web','test-next')
      for (const rev of [old,next]) {
        const data = JSON.parse(run(rev,'sh','/checks/stage.sh',rev))
        writeFileSync(join(evidence,rev+'.json'),JSON.stringify(data,null,2))
        packages[rev] = {php:data.php,laravel:data.laravel,lock:data.lock,packages:Object.keys(data.licenses).length}
      }
      assert.notEqual(packages[old].lock,packages[next].lock)
      timing.installed = packages
      run(active,'sh','/checks/start.sh','shared')
      step('activate',active)
      run(active,'sh','-ec','cd /site/current && php /checks/seed.php')
      compose('up','-d','test-gateway')
      console.log('Isolated FPM pools ready:',timing.method, timing.install)
    },
    verify(state) {
      assert.equal(state.revision,active)
      assert.equal(state.sapi,'fpm-fcgi')
      assert.equal(state.php,active === next ? '8.5' : '8.2')
      assert.equal(state.framework,packages[active].laravel)
      assert.equal(state.cached,true)
    },
    enqueue(withMail = false) {
      run(active,'php','/checks/ledger.php','enqueue',String(timing.ledger.length + 1),...(withMail ? ['mail'] : []))
    },
    reconcile(label, withMail = false) {
      const row = JSON.parse(run(active,'php','/checks/ledger.php','drain',String(timing.ledger.length + 1),...(withMail ? ['mail'] : [])))
      assert.equal(row.framework,packages[active].laravel)
      assert.equal(row.cancelled,['rollbackMs','restoreMs'].includes(label) ? 1 : 0)
      timing.ledger.push({label,...row})
      console.log(label, row)
      return row
    },
  }
}
