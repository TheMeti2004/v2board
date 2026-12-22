// Run from the repository root. See docs/p12-baseline.md for build and replay commands.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { measure, origin, prepareAccounts } from './panels.mjs'

const [input, trusted, destination, selected] = process.argv.slice(2)
const profiles = ['fresh', 'p11-utc', 'p11-shanghai', 'pre-001']
if (!input || !trusted || !destination || selected && !profiles.includes(selected))
  throw Error('Usage: node tests/baseline/run.mjs PACKAGE_DIRECTORY TRUSTED_RECORD NEW_OUTPUT [profile]')
const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const git = (...args) => execFileSync('git', args, {cwd:root, encoding:'utf8'}).trim()
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex')
const record = JSON.parse(readFileSync(trusted,'utf8'))
const { revision } = record
assert.match(revision,/^[0-9a-f]{40}$/)
assert.equal(git('rev-parse',revision+'^{commit}'),revision)
const bundle = resolve(input,'v2board-'+revision+'.tar.gz')
assert.equal(hash(bundle),record.full,'Wrong full package')
const output = resolve(destination)
assert(!existsSync(output),'Choose a new output directory')
const rel = relative(realpathSync(root),realpathSync(dirname(output)))
assert(rel && (rel === '..' || rel.startsWith('..'+sep) || resolve(root,rel)[0] !== root[0]),'Keep evidence outside Git')
const env = { ...process.env }
for (const key of Object.keys(env)) if (/^(COMPOSE_|E2E_|DB_|MYSQL_|REDIS_|APP_|PANEL_|ADMIN_UI|USER_UI)/i.test(key)) delete env[key]
const image = 'v2board-p9:php85'
const docker = (...args) => execFileSync('docker',args,{env, encoding:'utf8'}).trim()
const imageId = docker('image','inspect',image,'--format','{{.Id}}')
const run = mkdtempSync(join(tmpdir(),'v2board-p12-'))
const work = join(run,'checkout')
const old = 'f41ff8d809dc0c8d1a6ca26fedd443f62d22eccc'
mkdirSync(output)
try {
  mkdirSync(work)
  execFileSync('tar',['-xzf',bundle,'-C',work])
  assert.equal(hash(join(work,'release.json')),record.pin)
  assert.equal(hash(join(work,'composer.lock')),record.lock)
  assert(!existsSync(join(work,'.env')))
  const compose = join(work,'compose.testing.yaml')
  const schema = join(work,'database/install.sql')
  const legacySql = execFileSync('git',['show',old+':database/install.sql'],{cwd:root})
  const currentSql = readFileSync(schema)
  const metadata = {revision, tree:git('rev-parse',revision+'^{tree}'), package:record.full,
    oldSchema:old, imageId, node:process.version, created:new Date().toISOString(),
    harness:Object.fromEntries(['run.mjs','panels.mjs','probe.php'].map(f=>[f,hash(join(here,f))]))}
  writeFileSync(join(output,'run.json'),JSON.stringify(metadata,null,2)+'\n')
  for (const profile of selected ? [selected] : profiles) {
    writeFileSync(schema,profile === 'pre-001' ? legacySql : currentSql)
    await benchmark(profile,compose)
  }
} finally {
  if (dirname(run) === resolve(tmpdir()) && basename(run).startsWith('v2board-p12-'))
    rmSync(run,{recursive:true,force:true})
}

async function benchmark(profile,compose) {
  const utc = profile === 'fresh' || profile === 'p11-utc'
  const personal = profile.startsWith('p11-')
  const zone = utc ? 'UTC' : 'Asia/Shanghai'
  const missing = profile === 'pre-001'
  const id = randomBytes(10).toString('hex')
  const project = 'v2board-p12-'+id
  const testEnv = {...env,E2E_RUN:id,E2E_PASSWORD:randomBytes(24).toString('hex'),
    E2E_DB_PASSWORD:randomBytes(24).toString('hex'),E2E_APP_KEY:'base64:'+randomBytes(32).toString('base64')}
  const environment = {
    ...(utc ? {PANEL_INSTALL_VERSION:'1',PANEL_OPERATIONAL_TIMEZONE:'UTC'} : {}),
    ...(personal ? {PANEL_LANGUAGE_ENABLED:'true',PANEL_DISPLAY_TIME_ENABLED:'true',
      PANEL_ACCOUNT_PREFERENCES_ENABLED:'true'} : {}),
  }
  const override = {services:{
    'test-web':{environment,volumes:[
      {type:'bind',source:join(here,'probe.php'),target:'/baseline.php',read_only:true},
      {type:'bind',source:join(work,'database/upgrades'),target:'/var/www/html/database/upgrades',read_only:true},
    ]},
    'test-queue':{environment},
  }}
  const cache = env.V2BOARD_COMPOSER_FILES
  if (cache) override.services['test-deps'] = {
    environment:{COMPOSER_CACHE_DIR:'/tmp/composer-cache',COMPOSER_CACHE_READ_ONLY:'1',COMPOSER_DISABLE_NETWORK:'1'},
    volumes:[{type:'bind',source:realpathSync(cache),target:'/tmp/composer-cache/files',read_only:true}],
  }
  function stack(...args) {
    const r=spawnSync('docker',['compose','--project-directory',work,'--env-file',join(work,'.env.example'),
      '-p',project,'-f',compose,'-f','-',...args],{cwd:work,env:testEnv,encoding:'utf8',
      input:JSON.stringify(override),timeout:180000})
    if(r.status !== 0) {
      const hint=r.stderr.split('\n').filter(l=>!/token|password|secret|key/i.test(l)).slice(-6).join('\n')
      throw Error('Test project '+args[0]+' failed: '+hint.replaceAll(testEnv.E2E_PASSWORD,'[redacted]'))
    }
    return r.stdout.trim()
  }
  const php = (...args) => stack('exec','-T','test-web','php',...args)
  function inspect(stage) {
    const data=JSON.parse(php('/baseline.php',stage))
    assert.equal(data.calendar,zone)
    assert.equal(data.worker,[zone,zone,utc?'2028-02-29 16:00':'2028-03-01 00:00'].join('|'))
    assert.equal(data.accounts,8)
    assert.equal(data.orders,2)
    assert.equal(data.banned,0)
    assert.equal(data.jobs,0)
    return data
  }
  const schemaStatus = () => php('artisan','v2board:preferences-upgrade')
  const dir=join(output,profile)
  mkdirSync(dir)
  console.log(profile,'creating isolated services')
  try {
    assert.equal(docker('image','inspect',image,'--format','{{.Id}}'),imageId)
    stack('up','--no-build','--pull','never','-d')
    assert.equal(docker('network','inspect','--format','{{.Internal}}',project+'_default'),'true')
    let ready=false
    for(let i=0;i<80;i++){
      try {
        const response=await fetch(origin+'/__e2e',{redirect:'error',signal:AbortSignal.timeout(1500)})
        if(response.ok && (await response.json()).run===id) { ready=true; break }
      } catch {}
      await sleep(500)
    }
    assert.ok(ready,'No matching synthetic run')
    const health = await (await fetch(origin+'/api/v1/health',{redirect:'error'})).json()
    assert.deepEqual(health.data.checks,{mysql:true,redis:true})
    const policy=(await (await fetch(origin+'/api/v1/guest/comm/config',{redirect:'error'})).json()).data.preferences
    assert.deepEqual(policy.features,{language:personal,display:personal,account:personal})
    assert.equal(policy.operationalTimeZone,zone)
    assert.equal(policy.readLegacy,!utc)
    assert.match(schemaStatus(),missing?/001 pending/:/001 ready/)
    const seeded=inspect('prepare')
    assert.equal(seeded.tables,missing?28:29)
    const accounts=await prepareAccounts(id,testEnv.E2E_PASSWORD,personal)
    const before=inspect('check')
    assert.equal(before.preferences,personal?2:0)
    const result={profile,revision,policy,schema:missing?'pending':'ready',before}
    const save=()=>writeFileSync(join(dir,'state.json'),JSON.stringify(result,null,2)+'\n')
    save()
    await measure({dir,profile,accounts,personal})
    result.after=inspect('check')
    assert.deepEqual(result.after,before,'Unexpected change to orders, users or account preferences')
    if(missing){
      for(let i=0;i<2;i++) assert.match(php('artisan','v2board:preferences-upgrade','--apply'),/001 ready/)
      result.upgraded=inspect('check')
      assert.deepEqual(result.upgraded,{...before,tables:29})
    }
    save()
    console.log(profile,'worker, calendar, schema and unchanged ledger verified')
  } finally {
    stack('down','--timeout','10','--volumes')
  }
}
