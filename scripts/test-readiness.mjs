// Run from a clean checkout. Each invocation owns a new evidence directory.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { matrixResult, panelResult, rollbackResult } from '../tests/release/readiness.mjs'
import { p12Targets } from '../tests/release/targets.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const [mode, directory, ...args] = process.argv.slice(2)
const matrix = mode === 'matrix'
if (!directory || !(matrix ? !args.length : ['package', 'git'].includes(mode) && args.length === 6)) {
  throw Error('Usage: test-readiness.mjs matrix OUTPUT | (package|git) OUTPUT P11 OUT OLD_CACHE NEW_CACHE RECORD P11_RECORD')
}
const out = resolve(directory)
const parent = relative(realpathSync(root), realpathSync(dirname(out)))
if (!isAbsolute(parent) && parent !== '..' && !parent.startsWith('..' + sep)) {
  throw Error('Choose a new private directory outside the checkout')
}
const json = path => JSON.parse(readFileSync(path, 'utf8'))
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
const revision = git('rev-parse', 'HEAD')
const env = { ...process.env }
for (const name of Object.keys(env)) {
  if (/^(P1[012]_|P1[012]\d+_CAPTURE|PLAYWRIGHT_(JSON|HTML)_)/i.test(name)) delete env[name]
}
const report = {
  revision, mode, started: new Date().toISOString(), status: 'running',
  environment: { platform: process.platform, arch: process.arch, node: process.versions.node,
    browser: 'chrome', runner: process.env.GITHUB_ACTIONS === 'true' ? 'actions' : 'local' },
  steps: [],
}
const planned = matrix ? ['checkout', 'build', 'matrix'] : ['checkout', 'records', 'p12-fresh', 'p12-shanghai']
const start = performance.now()
mkdirSync(out, { mode: 0o700 })
const save = () => writeFileSync(join(out, 'summary.json'), JSON.stringify(report, null, 2) + '\n')
function clean() {
  if (git('status', '--porcelain') || git('rev-parse', 'HEAD') !== revision) throw Error('Expected the same clean commit')
}
function step(name, work) {
  const started = performance.now()
  const item = { name, passed: 0, failed: 1, skipped: 0 }
  report.steps.push(item)
  try {
    Object.assign(item, work() ?? { passed: 1, failed: 0 })
    if (item.failed || item.skipped || item.status && item.status !== 'passed') throw Error(name + ' incomplete')
  } finally {
    item.durationMs = Math.round(performance.now() - started)
    save()
  }
}
function node(args) {
  const child = spawnSync(process.execPath, args, { cwd: root, env, stdio: 'inherit' })
  if (child.status !== 0) throw Error('Readiness command failed: ' + args[0])
}

try {
  step('checkout', () => {
    clean()
    if (readFileSync(join(root, 'frontend/.nvmrc'), 'utf8').trim() !== process.versions.node) throw Error('Use frontend/.nvmrc')
    report.environment.docker = execFileSync('docker', ['info', '--format', '{{.ServerVersion}}'], { encoding: 'utf8' }).trim()
    report.environment.compose = execFileSync('docker', ['compose', 'version', '--short'], { encoding: 'utf8' }).trim()
    report.environment.playwright = json(join(root, 'frontend/node_modules/@playwright/test/package.json')).version
  })
  if (matrix) {
    step('build', () => {
      if (['release.json', 'bootstrap/cache/frontend.sha256'].some(file => existsSync(join(root, file)))) {
        throw Error('Use an unpackaged checkout for the source matrix')
      }
      const win = process.platform === 'win32'
      const build = spawnSync(win ? 'cmd.exe' : 'npm', [...(win ? ['/d', '/c', 'npm'] : []), 'run', 'build'],
        { cwd: join(root, 'frontend'), env, stdio: 'inherit' })
      if (build.status !== 0) throw Error('Frontend build failed')
    })
    step('matrix', () => {
      env.P11_MATRIX = '1'
      env.READINESS_MATRIX = join(out, 'cases.json')
      const child = spawnSync(process.execPath, ['tests/e2e/run.mjs', 'p11-matrix.spec.ts', '--workers=3',
        '--forbid-only', '--reporter=list,../tests/release/matrix-reporter.mjs'],
        { cwd: join(root, 'frontend'), env, stdio: 'inherit' })
      if (!existsSync(env.READINESS_MATRIX)) throw Error('Matrix did not produce results. Check the stack and Playwright output above.')
      const result = matrixResult(json(env.READINESS_MATRIX))
      if (child.status !== 0) result.status = 'failed'
      return result
    })
  } else {
    const [before, after, oldCache, newCache, record, fallback] = args.map(value => resolve(value))
    step('records', () => {
      const pair = p12Targets(json(fallback), json(record))
      if (pair.target.revision !== revision) throw Error('Candidate must match HEAD')
      for (const dir of [oldCache, newCache]) {
        if (!existsSync(join(dir, 'files'))) throw Error('Use the Composer cache parent containing files/')
      }
      report.candidate = pair.target
      report.fallback = pair.fallback
    })
    for (const [profile, action] of [['p12-fresh', '--panels'], ['p12-shanghai', 'matrix']]) {
      step(profile, () => {
        const path = join(out, profile)
        node(['tests/release/trial.mjs', before, after, oldCache, newCache, record, path, profile, action, mode, fallback])
        const location = join(path, mode + '-' + profile)
        const details = action === '--panels' ? panelResult(json(join(location, 'panels.json')), revision, mode)
          : rollbackResult(json(join(location, mode + '.json')), mode, revision)
        return { passed: 1, failed: 0, ...details }
      })
    }
  }
  clean()
  report.status = 'passed'
} finally {
  if (report.status !== 'passed') report.status = 'failed'
  for (const name of planned.slice(report.steps.length)) {
    report.steps.push({ name, durationMs: 0, passed: 0, failed: 0, skipped: 1 })
  }
  report.durationMs = Math.round(performance.now() - start)
  save()
  console.log('Readiness', revision, mode, report.status, report.durationMs, 'ms')
}
