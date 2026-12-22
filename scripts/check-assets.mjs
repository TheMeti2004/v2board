// Release contents, independent of any paths on the active site.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const baseline = 'e58b6dc32a17ff32266ec92d43b447abd781e69e'
const hash = data => createHash('sha256').update(data).digest('hex')
const json = file => JSON.parse(readFileSync(file, 'utf8'))
const admin = 'public/assets/admin/'
const user = 'public/theme/default/assets/'
const build = 'public/build/v2board/'

export function classify(path) {
  // Keep opaque assets out of the general source rules, including embedded fonts.
  const panel = path.startsWith(admin) ? admin : path.startsWith(user) ? user : null
  if (panel) {
    const file = path.slice(panel.length)
    if (/^static\/fa-(brands-400|regular-400|solid-900)\.[a-f0-9]{8}\.(woff2?|ttf|svg|eot)$/.test(file)) return 'fontawesome'
    if (/^static\/Simple-Line-Icons\.[a-f0-9]{8}\.(woff2?|ttf|svg|eot)$/.test(file)) return 'simpleline'
    if (/^(umi|components\.chunk|theme\/(default|black|darkblue|green))\.css$/.test(file)) return 'legacy-css'
    if (/^(umi|components\.async|vendors\.async)\.js$/.test(file)) return 'legacy-js'
    if (file === 'images/preview.svg') return 'artwork'
    if (/^images\/icon\/[^/]+\.png$/.test(file)) return 'logos'
    if (/^i18n\/[a-z]{2}-[A-Z]{2}\.js$/.test(file)) return panel === admin ? 'admin-text' : 'user-text'
    if (/^(env\.example|i18n|language-settings|settings-tabs|time-field|legacy-commerce|legacy-customer)\.js$/.test(file) ||
        /^(dashboard-stats|plan|i18n|customer)\.css$/.test(file)) return 'panel-source'
  }
  if (/^public\/assets\/((accessibility|account-preferences|tables)\.css|(account-preferences|legacy-(accessibility|language|tables|time)|panel-(preferences|time))\.js)$/.test(path) ||
      /^public\/theme\/default\/(dashboard\.blade\.php|config\.json)$/.test(path)) return 'panel-source'
  if (/^public\/paytaro-qr\/(pay\.php|widget\.js)$/.test(path) || /^app\/Payments\/Paytaro(QR)?\.php$/.test(path)) return 'paytaro'
  if (path === 'library/AlipayF2F.php' || /^app\/Payments\/\w+\.php$/.test(path)) return 'gateways'
  if (/^frontend\/src\/user\/(layout\/Verification\.tsx|pages\/OrderDetail\/stripe\.ts)$/.test(path)) return 'remote'
  if (/^frontend\/src\/(admin|user|shared)\/.+\.css$/.test(path)) return 'react-css'
  if (/^frontend\/src\/.+\/(locales\/[^/]+|messages|labels|gatewayText|i18n)\.ts$/.test(path)) return 'react-text'
  if (path === 'frontend/src/globals.d.ts' || /^frontend\/src\/(admin|user|shared)\/.+\.tsx?$/.test(path)) return 'react-source'
  if (/^resources\/(lang\/[a-z]{2}-[A-Z]{2}(\.json|\/(notifications|validation)\.php)|panel-errors\.json)$/.test(path)) return 'server-text'
  if (/^resources\/rules\/(app|default)\.[\w.-]+\.(conf|json|yaml)$/.test(path)) return 'rules'
  if (/^resources\/(js\/(app|bootstrap)\.js|sass\/app\.scss|views\/.+\.blade\.php)$/.test(path)) return 'templates'
  if (/^composer\.(lock|json)$/.test(path)) return 'composer'
  if (/^frontend\/package(-lock)?\.json$/.test(path)) return 'npm'
  if (/^docs\/notices\/(font-awesome-free|font-awesome-ofl|simple-line-icons|qrcodegen|qrcode-generator)\.txt$/.test(path)) return 'notices'
  if (path === 'frontend-licenses.txt') return 'npm-notices'
  if (path === 'release.json' || path === build+'manifest.json') return 'inventory'
  if (path.startsWith(build) && /^(assets\/(user|admin)-[\w-]+\.css|((admin|user)\/main|shared\/[\w-]+)-[\w-]+\.js)$/.test(path.slice(build.length))) return 'build'
  if (/^((app|bootstrap|config|routes|database)\/.+\.php|database\/(upgrades\/)?[\w-]+\.sql|public\/(web\.config|robots\.txt|index\.php))$/.test(path)) return 'application'
  if (/^(tests|frontend\/tests)\/.+\.(php|mjs|js|ts|tsx|json|sh|ps1|yaml|txt|template|conf)$/.test(path)) return 'tests'
  if (/^(docs\/[\w.-]+\.(md|patch)|docs\/asset-evidence\.json|LICENSE|CONTRIBUTING\.md|readme\.md|frontend\/README\.fa\.md)$/.test(path)) return 'project'
  if (/^(\.github\/workflows\/\w+\.yml|scripts\/[\w-]+\.(mjs|php)|docker\/(Dockerfile|[\w.-]+\.(php|ps1|sh|conf|md))|frontend\/(\.nvmrc|tsconfig\.json|(playwright|vite)\.config\.ts))$/.test(path) ||
      /^(artisan|cli-php\.ini|compose(\.testing)?\.yaml|phpunit\.xml|pm2\.yaml|(init|update)\.sh|(server|start|webman)\.php|\.(editorconfig|env\.example|gitattributes))$/.test(path) ||
      /^(.*\/)?\.gitignore$/.test(path)) return 'tooling'
  throw Error('Unclassified release file: ' + path)
}

// A reviewed group fingerprint covers every exact path and digest, sorted by path.
const pinned = ['fontawesome','simpleline','legacy-css','legacy-js','logos','paytaro','artwork',
  'admin-text','user-text','rules','notices','composer','npm','npm-notices']
export function fingerprints(files) {
  const names = Object.keys(files).sort()
  return Object.fromEntries(pinned.map(group => {
    const list = names.filter(name => classify(name) === group).map(name => [name, files[name]])
    return [group, {count:list.length, sha256:hash(JSON.stringify(list))}]
  }))
}

function scan(dir, prefix = '', files = {}) {
  for (const entry of readdirSync(dir, {withFileTypes:true})) {
    const name = prefix+entry.name
    const path = join(dir, entry.name)
    if (entry.isDirectory()) scan(path, name+'/', files)
    else if (entry.isFile()) files[name] = hash(readFileSync(path))
    else throw Error('Unsupported release entry: '+name)
  }
  return files
}

const notices = ['react','react-dom','scheduler','qrcode.react','darkreader','malevic']
const native = ['@rollup/rollup-linux-x64-gnu','@rollup/rollup-win32-x64-msvc']
export function verifyNotices(lock, text, modules) {
  const eligible = Object.entries(lock.packages).filter(([path,p]) => path && !p.dev)
  assert.deepEqual(eligible.map(([path]) => path).sort(), [...native,...notices].map(n=>'node_modules/'+n).sort(),
    'Review changes to frontend runtime or optional packages')
  for (const name of native) assert.equal(lock.packages['node_modules/'+name].optional, true)
  const expected = notices.map(name => {
    const installed = json(join(modules, name, 'package.json'))
    const locked = lock.packages['node_modules/'+name]
    assert.equal(installed.name, name)
    assert.equal(installed.version, locked.version, 'Wrong install for '+name)
    assert.equal(installed.license, locked.license, 'Wrong license for '+name)
    return name+' '+locked.version+'\n'+readFileSync(join(modules,name,'LICENSE'),'utf8')
  }).join('\n\n')
  assert.equal(hash(text), hash(expected), 'Frontend notice text differs from installed packages')
}

export function dependencies(full) {
  const lock = json(join(full,'frontend/package-lock.json'))
  verifyNotices(lock, readFileSync(join(full,'frontend-licenses.txt')), join(root,'frontend/node_modules'))
  const npm = Object.entries(lock.packages).filter(([path])=>path).map(([path,p]) => {
    assert(p.license && p.version && p.resolved?.startsWith('https://registry.npmjs.org/') &&
      p.integrity?.startsWith('sha512-'), 'Review npm source and license for '+path)
    return {path, version:p.version, source:p.resolved, license:p.license,
      use:p.dev ? 'development' : p.optional ? 'optional native' : 'runtime notice'}
  })
  const composer = json(join(full,'composer.lock'))
  const php = ['packages','packages-dev'].flatMap(set => composer[set].map(p => {
    assert(p.name && p.version && p.source?.url && p.source.reference && p.license?.length, 'Review Composer '+p.name)
    return {name:p.name, version:p.version, source:p.source.url, reference:p.source.reference, license:p.license,
      use:set === 'packages' ? 'production' : 'development'}
  }))
  return {npm,php}
}

export function compareTrees(meta, full, overlay, revision, pin) {
  assert.match(revision,/^[0-9a-f]{40}$/)
  assert.match(pin,/^[0-9a-f]{64}$/)
  assert.equal(meta.format,1)
  assert.equal(meta.revision,revision)
  assert.equal(full['release.json'],pin,'Release inventory differs from trusted pin')
  for (const key of Object.keys(meta.source)) {
    assert(!Object.hasOwn(meta.files,key) && !key.startsWith(build) &&
      !['release.json','frontend-licenses.txt'].includes(key), 'Invalid source entry: '+key)
  }
  assert(meta.files['frontend-licenses.txt'] && meta.files[build+'manifest.json'])
  for (const key of Object.keys(meta.files)) {
    assert(key === 'frontend-licenses.txt' || key.startsWith(build), 'Invalid overlay entry: '+key)
  }
  const generated = {...meta.files, 'release.json':pin}
  assert.deepEqual(overlay, generated, 'Mismatch in overlay files or hashes')
  assert.deepEqual(full, {...meta.source,...generated}, 'Mismatch in full package files or hashes')
}

export function reviewGroups(rows, catalog) {
  const groups = new Map()
  for (const [,id,status] of catalog.matchAll(/^\| ([a-z-]+) \| (recorded|hold|external) \|/gm)) {
    assert(!groups.has(id), 'Duplicate review group '+id)
    groups.set(id,status)
  }
  for (const row of rows) {
    assert(groups.has(row.group), 'Missing asset decision for '+row.group)
    row.decision = groups.get(row.group)
  }
  return [...groups].filter(([,status])=>status === 'hold').map(([id])=>id)
}

export function inspect(full, overlay, revision, pin) {
  const meta = json(join(full,'release.json'))
  const files = scan(full)
  const extra = scan(overlay)
  compareTrees(meta,files,extra,revision,pin)
  const rows = Object.keys(files).sort().map(path => ({
    path, group:classify(path), sha256:files[path], overlay:Object.hasOwn(extra,path),
  }))
  const held = reviewGroups(rows,readFileSync(join(root,'docs/assets.md'),'utf8'))
  const reference = json(join(root,'docs/asset-evidence.json'))
  const checked = fingerprints(files)
  if (revision === baseline) {
    // The original P11 archives predate the supplementary notices.
    assert.equal(checked.notices.count,0)
    delete checked.notices
    delete reference.notices
    held.push('missing-supplements')
  }
  for (const key of pinned) assert.deepEqual(checked[key],reference[key],'Recheck evidence for '+key)
  const {npm,php} = dependencies(full)
  return {revision,pin,full:rows.length,overlay:Object.keys(extra).length,held,rows,npm,php}
}

export function requireClearance(report) {
  assert(report.held.length === 0, 'Public package blocked. Review '+report.held.join(', '))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [full,overlay,rev,pin,...args] = process.argv.slice(2)
  if (!pin || args.some(a => a !== '--public' && !a.startsWith('--report=')))
    throw Error('Usage: node scripts/check-assets.mjs FULL OVERLAY REVISION PIN [--report=NEW_JSON] [--public]')
  const report = inspect(full,overlay,rev,pin)
  const output = args.find(arg=>arg.startsWith('--report='))
  if (output) writeFileSync(output.slice(9), JSON.stringify(report,null,2)+'\n', {flag:'wx',mode:0o600})
  console.log('Inventoried '+report.full+' full and '+report.overlay+' overlay files, '+
    report.php.length+' Composer and '+report.npm.length+' npm entries. Six frontend notices match.')
  console.log('Outstanding review groups: '+(report.held.join(', ') || 'none'))
  if (args.includes('--public')) requireClearance(report)
}
