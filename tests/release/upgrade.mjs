// Cross-runtime rehearsal. Never mount the working installation or its .env.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

// P9 keeps the P8 schema. Exercise the last historical SQL
// change against its actual parent, never the entire cumulative update file.
function schema(cwd, env, fresh) {
  const parent = '2f2182d1da8cf555ed19c6f29aaca49008f968c1'
  const sql = (rev, name) => execFileSync('git',['show',rev+':database/'+name+'.sql'],{cwd,encoding:'utf8'})
  const install = sql(env.CANDIDATE,'install')
  // P9 removes only the destructive preamble for each table. Keep the schema comparison exact.
  const previous = sql(env.PREVIOUS,'install')
  const withoutDrops = previous.replace(/^DROP TABLE IF EXISTS `([a-z0-9_]+)`;\n(?=CREATE TABLE `\1` \()/gm, '')
  assert.equal(install,withoutDrops)
  assert.doesNotMatch(install,/^\s*DROP\b/im)
  assert.equal(install.match(/^CREATE TABLE /gm)?.length,28)
  const dir = join(env.BUNDLES, 'schema')
  mkdirSync(dir, {recursive:true})
  const file = join(dir,'01-install.sql')
  writeFileSync(file, fresh ? '-- Populated only by the installer.\n' : sql(parent,'install'))
  const update = sql(env.CANDIDATE,'update')
  const before = sql(parent,'update')
  assert(update.startsWith(before))
  const delta = update.slice(before.length).trim()
  assert.match(delta, /^ALTER TABLE .v2_server_v2node.\s+ADD .trusted_x_forwarded_for. [^;]+;$/)
  writeFileSync(join(dir,'02-delta.sql'), fresh ? '-- Fresh schema\n' : delta+'\n')
}

export function upgradeTrial({compose, env, cwd, evidence, timing, fresh, targets}) {
  const next = env.CANDIDATE, old = env.PREVIOUS
  let active = fresh ? next : old
  const pool = rev => rev === next ? 'test-next' : 'test-web'
  const run = (rev,...args) => compose('exec','-T',pool(rev),...args)
  const step = (action,...args) => {
    const rev = action === 'activate' ? args[0] : action === 'reject' ? next : active
    if (action === 'reject') {
      compose('run','--rm','--no-deps','-T','--pull','never','test-wrong-php',
        'if php /tool/scripts/release.php activate "releases/$1" "$1" "$(cat "/input/$1.pin")" 2>/tmp/error; then exit 1; fi; ' +
        'grep -q "Unexpected PHP version" /tmp/error; test "$(readlink current)" = "/site/releases/$2"', 'negative',next,old)
    }
    const result = run(rev,'sh','/checks/step.sh',action,...args)
    if (action === 'reject') timing.rejections = ['extra .env','php','revision','pin','installed.json','installed.php','permissions','asset','manifest','source']
    if (action === 'activate') active = rev
    if (['activate','mode','theme'].includes(action)) {
      // Only signal the FPM master of this throwaway pool, wait for replacement workers.
      run(rev,'sh','/checks/reload.sh')
    }
    return result
  }
  const packages = {}
  const checkRuntime = rev => {
    const target = targets[rev]
    const id = compose('ps','-q',pool(rev)).trim()
    assert.match(id,/^[a-f0-9]{64}$/)
    const image = execFileSync('docker',['inspect','--format','{{.Image}}',id],{encoding:'utf8'}).trim()
    assert.equal(image,target.identity)
  }
  timing.ledger = []
  return {
    step,
    async start() {
      schema(cwd,env,fresh)
      compose('up','-d','--pull','never','test-web','test-next')
      for (const rev of [old,next]) {
        checkRuntime(rev)
        const data = JSON.parse(run(rev,'sh','/checks/stage.sh',rev))
        writeFileSync(join(evidence,rev+'.json'),JSON.stringify(data,null,2))
        for (const key of ['php','laravel','lock']) assert.equal(data[key],targets[rev][key])
        packages[rev] = {...targets[rev],packages:Object.keys(data.licenses).length}
      }
      timing.installed = packages
      run(active,'sh','/checks/start.sh')
      step('activate',active)
      run(active,'sh','-ec','cd /site/current && php /checks/seed.php')
      compose('up','-d','--pull','never','test-gateway')
      console.log('Isolated FPM pools ready:',timing.method, timing.install)
    },
    password() {
      if (!fresh) return env.E2E_PASSWORD
      const value = run(next,'cat','/site/.admin').trim()
      if (!/^[a-f0-9]{32}$/.test(value)) throw Error('Missing installed administrator')
      return value
    },
    verify(state) {
      assert.equal(state.revision,active)
      assert.equal(state.sapi,'fpm-fcgi')
      assert.equal(state.php,packages[active].php)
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
