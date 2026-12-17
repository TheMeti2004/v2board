// From the checkout root. Only the generated project may use the disposable data volumes.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'

const root = process.cwd()
const project = 'v2board-p94-' + randomBytes(10).toString('hex')
const dir = mkdtempSync(join(tmpdir(), project + '-'))
const env = { ...process.env }
for (const key of Object.keys(env)) if (/^(COMPOSE_|APP_|DB_|MYSQL_|REDIS_)/i.test(key)) delete env[key]

function run(bin, args, { cwd = dir, reject } = {}) {
  const result = spawnSync(bin, args, { cwd, env, encoding: 'utf8', timeout: 300000 })
  if (result.error) throw result.error
  if (reject && result.status !== 0 && reject.test(result.stdout + result.stderr)) return
  if (result.status !== 0 || reject) {
    const details = (result.stdout + result.stderr).split('\n')
      .filter(line => !/password|token|key|secret|@|base64/i.test(line)).slice(-14).join('\n')
    throw Error(bin + ' ' + args[0] + ' unexpected exit ' + result.status + '\n' + details)
  }
  return result.stdout.trim()
}
const docker = (...args) => run('docker', args)
const compose = (...args) => docker('compose', ...args)
const inside = (service, ...args) => compose('exec', '-T', service, ...args)
const rejectRun = (role, reject) => run('docker',
  ['compose','run','--rm','--no-deps','-T', role, 'php','-v'], { reject })
const inspect = (id, format) => docker('inspect','--format', format, id)
const writers = ['scheduler','horizon']
const config = () => JSON.parse(compose('config','--format','json'))
const data = ['database', 'redis'].map(name => project + '_' + name)
const diskLabel = name => docker('volume','inspect','--format','{{index .Labels "v2board.bootstrap"}}',name)
const created = new Map()
const file = name => join(dir, name)
const source = name => readFileSync(join(root, name), 'utf8')
let started = false

async function verifyLive(since, fresh = false) {
  const image = docker('image','inspect','--format','{{.Id}}','v2board-p9:php85')
  for (const service of ['app', ...writers]) {
    const id = compose('ps','-q',service)
    assert.match(id, /^[a-f0-9]{64}$/)
    assert.equal(inspect(id,'{{.Image}}'),image)
    const result = inside(service,'php','docker/check-runtime.php','development')
    console.log(service, result)
    assert.match(result, /PHP 8\.5\..*Laravel 13\./)
    if (service !== 'app') {
      assert.equal(inspect(id,'{{.Config.StopSignal}}'),'SIGTERM')
      rejectRun(service, /Previous .* is still running/)
    }
  }
  const port = compose('port','web','80')
  assert.match(port, /^127\.0\.0\.1:\d+$/)
  const response = await fetch('http://' + port + '/api/v1/health', {signal:AbortSignal.timeout(10000)})
  assert.equal(response.status, 200)
  assert.deepEqual((await response.json()).data, {status:'ok',checks:{mysql:true,redis:true}})
  for (let i=0; i<40; i++) {
    const state = JSON.parse(inside('app','php','docker/local-state.php'))
    assert.equal(state.users, 1)
    assert.equal(state.orders, 0)
    assert(state.masters <= 1)
    if (state.masters === 1 && state.heartbeat >= since) {
      // First visit writes theme defaults and refreshes the compiled configuration.
      inside('app','php','docker/local-state.php','--panels')
      if (fresh) {
        inside('app','test','-s','bootstrap/cache/config.php')
      }
      console.log('Both panels, HTTP health, one Horizon master and a fresh scheduler heartbeat passed.')
      return JSON.parse(inside('app','php','docker/local-state.php'))
    }
    await sleep(2000)
  }
  throw Error('Timed out waiting for a single master and a fresh scheduler heartbeat')
}

function stopWriters() {
  const ids = writers.map(service => compose('ps','-q',service))
  compose('stop', ...writers)
  for (const id of ids) {
    assert.equal(inspect(id,'{{.State.Status}} {{.State.ExitCode}} {{.State.OOMKilled}}'),'exited 0 false')
  }
  assert.equal(JSON.parse(inside('app','php','docker/local-state.php')).masters,0)
  console.log('Both previous writers exited cleanly and no Horizon master remains.')
}

try {
  assert(!docker('volume','ls','--format','{{.Name}}').split(/\r?\n/).some(n => n.startsWith(project)))
  // No local settings, vendor, build caches or ignored files are copied.
  run('git',['-c','core.autocrlf=false','archive','--format=tar','--output='+file('source.tar'),'HEAD',
    'app','artisan','bootstrap','config','database','library','public','resources','routes','storage',
    'tests','.env.example'],{cwd:root})
  run('tar',['-xf','source.tar'])
  mkdirSync(file('docker'))
  for (const name of ['app/Support/FreshInstallation.php','app/Console/Commands/V2boardInstall.php',
    'app/Console/Commands/V2boardUpdate.php','composer.json','composer.lock','phpunit.xml','database/install.sql',
    'docker/Dockerfile','docker/setup.ps1','docker/local-admin.php','docker/local-state.php',
    'docker/nginx.conf','docker/local-runtime.sh','docker/check-runtime.php']) {
    copyFileSync(join(root, name),file(name))
  }
  writeFileSync(file('compose.yaml'), source('compose.yaml')
    .replace(/^name: v2board-local$/m, 'name: ' + project).replace('127.0.0.1:8080:80','127.0.0.1::80'))
  assert(!existsSync(file('compose.override.yaml')) && !existsSync(file('.env')))
  run('pwsh',['-NoProfile','-File','docker/setup.ps1','-Fresh','-ProjectName',project])
  for (const name of data) {
    const label = diskLabel(name)
    assert.match(label,/^[a-f0-9]{32}$/)
    created.set(name,label)
  }
  const model = config()
  assert.equal(model.name,project)
  assert.equal(model.services.web.ports[0].host_ip,'127.0.0.1')
  assert(!model.services.web.ports[0].published)
  for (const service of ['app','prepare', ...writers]) {
    const s = model.services[service]
    assert.equal(s.image, 'v2board-p9:php85')
    const volumes = s.volumes.filter(m => m.type === 'volume')
    assert.deepEqual(volumes.map(m => m.source).sort(), ['bootstrap9','vendor9','views9'])
    assert(volumes.every(m => m.volume.nocopy && model.volumes[m.source].name === project + '_' + m.source))
  }
  for (const service of writers) {
    assert.match(model.services[service].stop_grace_period,/^(100s|1m40s)$/)
    assert.equal(model.services[service].depends_on.app.condition,'service_healthy')
  }
  started = true
  console.log('Fresh project, isolated volumes and private loopback port verified.')
  compose('config','-q')
  compose('build','app')
  compose('up','-d','--wait','mysql','redis')
  rejectRun('app',/owner|prepare service/)
  compose('run','--rm','--no-deps','-T','prepare')
  compose('run','--rm','--no-deps','-T','app','php','docker/local-admin.php','--fresh')
  console.log('Cold preparation and explicit fresh installer passed.')
  const installed = readFileSync(file('.env'))
  const since = Math.floor(Date.now()/1000)
  compose('up','-d','--wait')
  const first = await verifyLive(since,true)
  // Follow the preview guide. A root-owned cache prevents every PHP role starting.
  compose('exec','-T','--user','www-data','app','php','artisan','config:cache')
  assert.equal(inside('app','stat','-c','%U:%G','bootstrap/cache/config.php'),'www-data:www-data')
  const cachedAt = Math.floor(Date.now()/1000)
  compose('restart','app',...writers)
  const cached = await verifyLive(cachedAt)
  assert.equal(cached.settings,first.settings)
  console.log('Preview cache kept worker ownership and all three roles restarted.')
  inside('app','php','artisan','horizon:status')
  inside('app','php','artisan','schedule:list')
  const ids = writers.map(s=>compose('ps','-q',s))
  compose('up','-d')
  assert.deepEqual(writers.map(s=>compose('ps','-q',s)), ids)
  stopWriters()
  compose('stop')
  const lock = readFileSync(file('composer.lock'))
  writeFileSync(file('composer.lock'), Buffer.concat([lock, Buffer.from('\n')]))
  rejectRun('app',/fingerprint mismatch/)
  writeFileSync(file('composer.lock'),lock)
  const owner = uid => compose('run','--rm','--no-deps','-T','--entrypoint','chown','prepare',uid,'bootstrap/cache')
  owner('0:0')
  rejectRun('app',/Unexpected cache owner/)
  owner('www-data:www-data')
  console.log('Missing preparation, duplicate writers, wrong fingerprint and wrong ownership rejected.')
  const restarted = Math.floor(Date.now()/1000)
  compose('up','-d')
  const second = await verifyLive(restarted)
  assert(second.heartbeat > first.heartbeat)
  assert.equal(second.settings,first.settings)
  assert(installed.equals(readFileSync(file('.env'))))
  assert(lock.equals(readFileSync(file('composer.lock'))))
  stopWriters()
  console.log('Restart preserved the application key, settings, lock file and original administrator.')
} catch (error) {
  if (started) {
    const logs = compose('logs','--tail','20','prepare','app','horizon','scheduler')
    console.error(logs.split('\n').filter(l=>/failed|error|unexpected|denied|mismatch|missing|exception|cache|prepare|running/i.test(l)
      && !/key|password|token|secret|@|base64/i.test(l)).slice(-8).join('\n'))
  }
  throw error
} finally {
  if (started) compose('down','--volumes')
  for (const [name,label] of created) {
    assert.equal(diskLabel(name),label)
    docker('volume','rm', name)
  }
  rmSync(dir, {recursive:true, force:true})
}
