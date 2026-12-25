import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const project = fileURLToPath(new URL('../frontend/', import.meta.url))
const readLock = () => JSON.parse(readFileSync(new URL('../frontend/package-lock.json', import.meta.url)))

export function checkReport(result, lock) {
  if (result.error) throw result.error
  if (result.signal || result.status !== 0 || result.stderr?.trim()) {
    // Preserve advisory names and distinguish registry failures from clean responses.
    throw Error('npm audit failed (exit ' + result.status + '): ' +
      (result.stderr || result.stdout || '').trim().slice(0, 1800))
  }
  const report = JSON.parse(result.stdout)
  assert.equal(report.auditReportVersion, 2, 'Unknown npm audit format')
  assert(!report.error && !report.message, 'Registry error in npm audit response')
  assert.deepEqual(report.vulnerabilities, {}, 'npm audit reported advisories')
  assert.deepEqual(report.metadata?.vulnerabilities,
    {info:0, low:0, moderate:0, high:0, critical:0, total:0}, 'Missing or nonzero audit counts')
  const entries = Object.keys(lock.packages).filter(Boolean)
  assert(lock.lockfileVersion === 3 && entries.length > 0, 'Expected a populated npm v3 lock')
  assert.equal(report.metadata.dependencies?.total, entries.length, 'Incomplete npm lock coverage')
  return entries.length
}

export function audit(run = spawnSync) {
  const args = ['audit', '--package-lock-only', '--include=dev', '--include=optional', '--include=peer',
    '--audit-level=low', '--json', '--ignore-scripts', '--registry=https://registry.npmjs.org/']
  const win = process.platform === 'win32'
  const result = run(win ? 'cmd.exe' : 'npm', win ? ['/d','/c','npm',...args] : args,
    {cwd:project, encoding:'utf8', timeout:180000, maxBuffer:4*1024*1024})
  const count = checkReport(result, readLock())
  console.log('npm audit passed for the full frontend lock (' + count + ' entries).')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) audit()
