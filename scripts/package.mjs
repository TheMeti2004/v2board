// Build exclusively from a committed tree. Never package the host working copy.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'

const [revision, output, record] = process.argv.slice(2)
if (!/^[0-9a-f]{40}$/.test(revision ?? '') || !output)
  throw Error('Usage: node scripts/package.mjs <full Git commit> <new output directory> [separate trusted record]')
const out = resolve(output)
if (record && (resolve(record) === out || resolve(record).startsWith(out + sep) || existsSync(record))) {
  throw Error('Use a new trusted record outside the package directory')
}
if (existsSync(out)) throw Error('Choose a new output directory')
const sha256 = file => createHash('sha256').update(readFileSync(file)).digest('hex')
const run = (cwd, exe, args) => execFileSync(exe, args, {cwd, stdio: 'inherit'})
const scratch = mkdtempSync(join(tmpdir(), 'v2board-build-'))
const root = join(scratch, 'source')
const ui = join(root, 'frontend')
const assets = 'public/build/v2board'
const read = file => readFileSync(join(root, file), 'utf8')
function inventory(dir) {
  const files = {}
  for (const entry of readdirSync(dir, {withFileTypes: true})) {
    const file = join(dir, entry.name)
    const name = relative(root, file).split(sep).join('/')
    if (entry.isDirectory()) Object.assign(files, inventory(file))
    else if (entry.isFile()) files[name] = sha256(file)
    else throw Error('Unsupported file ' + name)
  }
  return files
}
function build() {
  const head = execFileSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8'}).trim()
  if (revision !== head) throw Error('Check out the requested commit before building')
  const archive = join(scratch, 'source.tar')
  mkdirSync(root)
  run('.', 'git', ['-c','core.autocrlf=false','-c','core.eol=lf','archive','--format=tar','--output='+archive, revision])
  run(root, 'tar', ['-xf', archive])
  const source = inventory(root)
  for (const name of Object.keys(source)) {
    if (/(^|\/)\.env(?!\.example$)|^\.local-|^config\/(v2board\.php|theme\/.*\.php)|^(vendor|node_modules|public\/build|frontend\/(node_modules|test-results))\/|^storage\/(?!.*\.gitignore$)/.test(name) ||
        /^public\/(theme\/default\/assets\/custom\.(css|js)|assets\/admin\/custom\.css|storage\/|clients\/)/.test(name) ||
        /^bootstrap\/cache\/(?!\.gitignore$)/.test(name) || ['release.json','frontend-licenses.txt'].includes(name))
      throw Error('Refusing local file ' + name)
  }
  if (read('frontend/.nvmrc').trim() !== process.versions.node) throw Error('Use the pinned Node version')
  const npm = args => process.platform === 'win32'
    ? run(ui, 'cmd.exe', ['/d','/c','npm', ...args]) : run(ui, 'npm', args)
  npm(['ci','--no-fund','--no-audit'])
  npm(['run','build'])
  const licenses = ['react','react-dom','scheduler','qrcode.react','darkreader','malevic'].map(name => {
    const base = 'frontend/node_modules/' + name
    return name + ' ' + JSON.parse(read(base+'/package.json')).version + '\n' + read(base+'/LICENSE')
  })
  writeFileSync(join(root, 'frontend-licenses.txt'), licenses.join('\n\n'))
  const files = { ...inventory(join(root, assets)), 'frontend-licenses.txt': sha256(join(root,'frontend-licenses.txt')) }
  const manifest = JSON.parse(read(assets+'/manifest.json'))
  for (const panel of ['admin','user']) {
    const entry = manifest['src/'+panel+'/main.tsx']
    if (entry?.isEntry !== true || !entry.css?.length) throw Error('Missing ' + panel + ' build')
  }
  if (!source['composer.lock'] || !source['composer.json']) throw Error('Missing root dependency files')
  const release = {format: 1, revision, node: process.versions.node, source, files}
  writeFileSync(join(root,'release.json'), JSON.stringify(release,null,2)+'\n')
  mkdirSync(out, {recursive:true})
  const name = 'v2board-' + revision
  const bundle = join(out,name+'.tar.gz')
  const overlay = join(out,name+'-assets.tar.gz')
  run(root,'tar',['-czf',bundle,'--exclude=./frontend/node_modules','--exclude=frontend/node_modules','.'])
  run(root,'tar',['-czf',overlay,'release.json','frontend-licenses.txt',assets])
  const sums = [bundle,overlay].map(file => sha256(file)+'  '+basename(file))
  writeFileSync(join(out,'SHA256SUMS'),sums.join('\n')+'\n')
  writeFileSync(join(out,'release.sha256'),sha256(join(root,'release.json'))+'\n')
  if (record) {
    const trusted = { revision, pin: sha256(join(root,'release.json')), lock: source['composer.lock'],
      full: sha256(bundle), assets: sha256(overlay) }
    writeFileSync(record, JSON.stringify(trusted,null,2)+'\n', {flag:'wx', mode:0o600})
  }
  console.log('Built', revision, 'from', Object.keys(source).length, 'source files')
}
try { build() } finally {
  if (dirname(scratch) === resolve(tmpdir()) && basename(scratch).startsWith('v2board-build-'))
    rmSync(scratch, {recursive:true, force:true})
}
