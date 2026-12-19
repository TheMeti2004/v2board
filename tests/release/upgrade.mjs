// Cross-runtime rehearsal. Never mount the working installation or its .env.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

// Exercise the last historical SQL
// change against its actual parent, never the entire cumulative update file.
function schema(cwd, env, fresh) {
  const parent = '2f2182d1da8cf555ed19c6f29aaca49008f968c1'
  const sql = (rev, name) => execFileSync('git',['show',rev+':database/'+name+'.sql'],{cwd,encoding:'utf8'})
  const install = sql(env.CANDIDATE,'install')
  // P9 removed destructive preambles. P11 adds exactly one independently versioned table.
  const previous = sql(env.PREVIOUS,'install')
  const withoutDrops = previous.replace(/^DROP TABLE IF EXISTS `([a-z0-9_]+)`;\n(?=CREATE TABLE `\1` \()/gm, '')
  const delta001 = sql(env.CANDIDATE,'upgrades/001_user_preferences').trim()
  const table = delta001.replace(/^CREATE TABLE IF NOT EXISTS /, 'CREATE TABLE ')
  assert(install.trimEnd().endsWith(table))
  const baseline = text => text.trimEnd().endsWith(table) ? text.trimEnd().slice(0,-table.length).trimEnd() : text.trimEnd()
  assert.equal(baseline(install),baseline(withoutDrops))
  assert.doesNotMatch(install,/^\s*DROP\b/im)
  assert.equal(install.match(/^CREATE TABLE /gm)?.length,29)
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
  let live
  let switching = false
  function rotate(rev) {
    // The gateway starts after the initial activation. Later changes use a
    // separate FPM master, so neither in-flight reads nor writes need a retry.
    assert(!switching, 'Previous gateway switch did not finish draining')
    const primary = pool(rev)
    const offline = live?.[rev] === primary ? primary+'-spare' : primary
    compose('exec','-T',offline,'sh','/checks/reload.sh','offline')
    if (!live) return

    // Use the candidate's FastCGI client for both PHP versions. Check the
    // actual web process, including its loaded config, before serving traffic.
    const probe = (script,uri) => {
      const response = run(next,'env','-i','REQUEST_METHOD=GET','SERVER_PROTOCOL=HTTP/1.1',
        'HTTP_HOST=127.0.0.1:'+env.TRIAL_PORT,'RELEASE_ROOT=/site/releases/'+rev+'/public',
        'SCRIPT_FILENAME='+script,'SCRIPT_NAME=/index.php','REQUEST_URI='+uri,
        '/usr/bin/cgi-fcgi','-bind','-connect',offline+':9000')
      const [headers,body] = response.split(/\r?\n\r?\n/)
      assert.doesNotMatch(headers,/^Status: (?!200)/mi)
      return JSON.parse(body)
    }
    const state = probe('/checks/status.php','/__e2e')
    assert.equal(state.run,env.E2E_RUN)
    assert.equal(state.revision,rev)
    assert.equal(state.php,targets[rev].php)
    assert.equal(state.framework,targets[rev].laravel)
    assert.equal(state.calendar,env.TRIAL_ZONE)
    assert.equal(state.cached,true)
    const health = probe('/site/releases/'+rev+'/public/index.php','/api/v1/health')
    assert.deepEqual(health.data.checks,{mysql:true,redis:true})
    const selected = {...live,[rev]:offline}
    switching = true
    compose('exec','-T','test-gateway','sh','/switch.sh','switch',selected[old],selected[next])
    live = selected
    switching = false
  }
  const step = (action,...args) => {
    const rev = action === 'activate' ? args[0] : action === 'reject' ? next : active
    if (action === 'reject') {
      compose('run','--rm','--no-deps','-T','--pull','never','test-wrong-php',
        'if php /tool/scripts/release.php activate "releases/$1" "$1" "$(cat "/input/$1.pin")" 2>/tmp/error; then exit 1; fi; ' +
        'grep -q "Unexpected PHP version" /tmp/error; test "$(readlink current)" = "/site/releases/$2"', 'negative',next,old)
    }
    const result = run(rev,'sh','/checks/step.sh',action,...args)
    if (action === 'reject') timing.rejections = ['extra .env','php','revision','pin','installed.json','installed.php',
      'permissions','parent traversal','missing views','wrong views','linked views','asset','manifest','source']
    if (['activate','mode','theme'].includes(action)) rotate(rev)
    if (action === 'activate') active = rev
    return result
  }
  const packages = {}
  const checkRuntime = (rev,service) => {
    const target = targets[rev]
    const id = compose('ps','-q',service).trim()
    assert.match(id,/^[a-f0-9]{64}$/)
    const image = execFileSync('docker',['inspect','--format','{{.Image}}',id],{encoding:'utf8'}).trim()
    assert.equal(image,target.identity)
  }
  timing.ledger = []
  return {
    step,
    async start() {
      schema(cwd,env,fresh)
      compose('up','-d','--pull','never','test-web','test-next','test-web-spare','test-next-spare')
      for (const rev of [old,next]) {
        checkRuntime(rev,pool(rev))
        checkRuntime(rev,pool(rev)+'-spare')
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
      live = {[old]:pool(old),[next]:pool(next)}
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
      assert.equal(state.calendar,env.TRIAL_ZONE)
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
