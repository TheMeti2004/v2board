// Run from a Git checkout. Only the generated project may reach these throwaway databases.
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { basename, dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

assert.equal(process.argv.length,2,'Usage: node tests/backend/install.mjs')
const root = fileURLToPath(new URL('../../', import.meta.url))
const image = 'v2board-p9:php85'
const id = 'v2-install-' + randomBytes(10).toString('hex')
const dir = mkdtempSync(join(tmpdir(), id + '-'))
const file = join(dir,'compose.yaml')
const env = { ...process.env, P92_PASSWORD: randomBytes(24).toString('hex') }
for (const k of Object.keys(env)) if (/^(COMPOSE_|DB_|MYSQL_|REDIS_|APP_|PANEL_)/i.test(k)) delete env[k]

function run(bin, args, ok = true, cwd = dir) {
  const r = spawnSync(bin, args, {env, cwd, encoding:'utf8', timeout:150000})
  if (r.error) throw r.error
  if (ok !== (r.status === 0)) {
    const why = bin === 'docker' && args[0] === 'run' ? r.stderr.slice(-700) : ''
    const message = why || r.stderr.split('\n').filter(line => !/password|token|secret|key/i.test(line)).slice(-6).join('\n')
    throw Error('Unexpected exit from ' + bin + ' ' + args[0] + ' (' + r.status + ') ' + message.replaceAll(env.P92_PASSWORD, '[redacted]'))
  }
  return ok ? r.stdout.trim() : r.stderr
}
const compose = (project, args, ok = true) => run('docker',
  ['compose','--project-directory',dir,'-p',project,'-f',file,...args],ok)
const setup = (args, ok) => run('pwsh',['-NoProfile','-File',join(dir,'docker/setup.ps1'),...args],ok)
const fresh = ['-Fresh','-ProjectName',id]
const disks = ['database','redis'].map(key=>id+'_'+key)
const volumeList = () => run('docker',['volume','ls','--format','{{.Name}}']).split(/\r?\n/)
const text = path => readFileSync(join(root,path),'utf8').replaceAll('\r\n','\n')
const digest = path => readFileSync(join(dir,path))
let started = false
try {
  assert(!volumeList().some(name => name.startsWith(id)))
  // Export only tracked files. Overlay the installer under test, including uncommitted edits.
  const baseline = 'f41ff8d809dc0c8d1a6ca26fedd443f62d22eccc'
  for (const [file,revision] of [['source.tar','HEAD'],['baseline.tar',baseline]]) {
    run('git',['-c','core.autocrlf=false','-c','core.eol=lf','archive','--format=tar',
      '--output='+join(dir,file),revision,'app','artisan','bootstrap','composer.json','config','database',
      'library','resources','routes','storage','.env.example','scripts','update.sh'],true,root)
  }
  // Backport just the clock selector to the last pre-P11 release. No other candidate code.
  mkdirSync(join(dir,'config'))
  const previous = run('git',['show',baseline+':config/app.php'],true,root)
  writeFileSync(join(dir,'config/app.php'),previous+'\n')
  run('git',['apply','--no-index',join(root,'docs/p11-calendar-backport.patch')])
  copyFileSync(join(dir,'config/app.php'),join(dir,'compatible.php'))
  // Download only the locked production packages before provisioning any test credentials.
  // The installer runs on the internal network with Composer networking disabled.
  const packages = join(dir,'packages')
  mkdirSync(packages)
  const inputs = ['composer.json','composer.lock'].flatMap(name => [
    '--mount','type=bind,source='+join(root,name)+',target=/var/www/html/'+name+',readonly',
  ])
  run('docker',['run','--rm','--pull','never',...inputs,
    '--mount','type=bind,source='+packages+',target=/out',image,'sh','-ec',[
      'mkdir -p app library database/seeds database/factories',
      'composer install --no-dev --no-progress --no-interaction --no-plugins --no-scripts --prefer-dist --quiet',
      'composer check-platform-reqs --no-dev --no-plugins --no-scripts --quiet',
      'tar -czf /out/vendor.tar.gz -C vendor .',
    ].join('\n')])
  for (const path of ['composer.json','composer.lock','app/Support/FreshInstallation.php','app/Console/Commands/V2boardInstall.php',
    'app/Console/Commands/V2boardUpdate.php','database/install.sql','init.sh','update.sh','docker/local-admin.php',
    'config/frontend.php','config/app.php','app/Support/PanelPreferences.php','public/index.php',
    'app/Http/Controllers/V1/Guest/CommController.php','tests/backend/install.php',
    'scripts/release.php','scripts/release-calendar.php','tests/Support/CalendarQueueProbe.php',
    'tests/backend/calendar-runtime.php','tests/backend/calendar-ledger.php',
    'app/Http/Controllers/V1/Admin/StatController.php','app/Console/Commands/V2boardStatistics.php',
    'app/Services/StatisticalService.php','app/Jobs/StatUserJob.php','app/Jobs/StatServerJob.php',
    'app/Console/Commands/ResetTraffic.php','app/Console/Commands/CheckRenewal.php',
    'app/Services/OrderService.php','app/Support/TrafficReset.php','app/Exceptions/PanelError.php',
    'app/Console/Commands/UpgradePreferences.php','database/upgrades/001_user_preferences.sql']) {
    mkdirSync(dirname(join(dir,'overlay',path)),{recursive:true})
    writeFileSync(join(dir,'overlay',path),text(path))
  }
  mkdirSync(join(dir,'docker'))
  copyFileSync(join(root,'docker/setup.ps1'),join(dir,'docker/setup.ps1'))
  copyFileSync(join(root,'.env.example'),join(dir,'.env.example'))
  const composeFile = text('compose.yaml')
    .replace(/^name: v2board-local$/m,'name: '+id)
    .replace('MYSQL_RANDOM_ROOT_PASSWORD: "yes"', 'MYSQL_ROOT_PASSWORD: $'+'{P92_PASSWORD}\n      MYSQL_ROOT_HOST: "%"')
  assert(composeFile.startsWith('name: '+id+'\n') && composeFile.includes('MYSQL_ROOT_HOST: "%"'))
  assert(!composeFile.includes('docker-entrypoint-initdb.d'))
  writeFileSync(file,composeFile+'\nnetworks:\n  default:\n    internal: true\n')
  assert.match(setup([],false),/-Fresh/)
  assert.match(setup([...fresh,'-OperationalTimeZone','Europe/Berlin'],false),/OperationalTimeZone/)
  assert.doesNotMatch(text('.env.example'),/^PANEL_(INSTALL_VERSION|OPERATIONAL_TIMEZONE)=/m)
  assert.match(setup(['-Fresh'],false),/project name/i)
  assert(!existsSync(join(dir,'.env')))
  setup(fresh,true)
  const dotenv = digest('.env')
  assert.equal(dotenv.toString().split(/\r?\n/).filter(line => line === 'PANEL_INSTALL_VERSION=1').length, 1)
  assert.equal(dotenv.toString().split(/\r?\n/).filter(line => line === 'PANEL_OPERATIONAL_TIMEZONE=UTC').length, 1)
  assert.match(setup(fresh,false),/Existing configuration/)
  assert(dotenv.equals(digest('.env')))
  const missing = id+'-renamed'
  try {
    assert.match(compose(missing,['up','-d','--no-build','--pull','never','mysql'],false),/external volume|declared as external/i)
  } finally {
    compose(missing,['down','--timeout','5'])
  }
  assert(!volumeList().some(name => name.startsWith(missing)))
  started = true
  compose(id,['up','-d','--no-build','--pull','never','--wait','--wait-timeout','100','mysql','redis'])
  const network = id+'_default'
  assert.equal(run('docker',['network','inspect','--format','{{.Internal}}',network]),'true')
  const prepare = [
    'set -eu','tar -xf /fixture/source.tar','cp -R /fixture/overlay/. .',
    'mkdir vendor','tar -xzf /fixture/packages/vendor.tar.gz -C vendor',
    'mkdir /tmp/prior','tar -xf /fixture/baseline.tar -C /tmp/prior',
    'mkdir -p /tmp/prior/bootstrap/cache /tmp/prior/storage/framework/cache /tmp/prior/storage/framework/sessions /tmp/prior/storage/framework/views /tmp/prior/storage/logs',
    'cp -R vendor /tmp/prior/vendor',
    'mkdir -p bootstrap/cache storage/framework/views storage/framework/cache storage/framework/sessions storage/logs',
    'php -l scripts/release.php', 'chown -R www-data:www-data bootstrap/cache storage',
    'php-fpm -d opcache.enable=0 -D', 'php tests/backend/install.php'
  ].join('\n')
  console.log(run('docker',['run','--rm','--pull','never','--network',network,'--env','P92_PASSWORD',
    '--env','P92_PROJECT='+id,'--env','COMPOSER_DISABLE_NETWORK=1',
    '--mount','type=bind,source='+dir+',target=/fixture,readonly',
    image,'sh','-ec',prepare]))
  assert(dotenv.equals(digest('.env')))
  // Even if someone lost their local file, existing data volumes must block a new key.
  rmSync(join(dir,'.env'))
  assert.match(setup(fresh,false),/Existing or unknown volumes/)
  assert(!existsSync(join(dir,'.env')))
  console.log('Fresh setup, repeated setup, missing volumes, renamed project and missing .env passed.')
} finally {
  if (started) compose(id,['--env-file',join(dir,'.env.example'),'down','--timeout','10'])
  const existing = volumeList()
  for (const name of disks) {
    if (!existing.includes(name)) continue
    const [v] = JSON.parse(run('docker',['volume','inspect',name]))
    assert.equal(v.Labels['com.docker.compose.project'],id)
    assert.match(v.Labels['v2board.bootstrap'],/^[a-f0-9]{32}$/)
    run('docker',['volume','rm',name])
  }
  if (dirname(dir) === resolve(tmpdir()) && basename(dir).startsWith(id+'-')) rmSync(dir,{recursive:true,force:true})
}
