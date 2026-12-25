import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { matrixResult, panelResult, rollbackResult } from './readiness.mjs'
import { mergedP11 } from './targets.mjs'

const read = file => readFileSync(new URL('../../' + file, import.meta.url), 'utf8')

test('the clean matrix requires every panel, entry and locale once', () => {
  const cases = []
  for (const panel of ['admin','user']) for (const ui of ['preview','legacy']) {
    for (const locale of ['en-US','fa-IR','ru-RU','zh-CN']) {
      cases.push({ title: 'P11.9 ' + panel + ' ' + ui + ' ' + locale, status: 'passed', attempts: 1 })
    }
  }
  const result = () => matrixResult({ status: 'passed', cases })
  assert.equal(result().passed, 16)
  cases[0].attempts++
  cases[1].status = 'skipped'
  cases[2].status = 'timedOut'
  assert.deepEqual(result(), { status: 'passed', passed: 13, failed: 2, skipped: 1 })
  cases[0] = cases[1]
  assert.throws(result)
  cases.pop()
  assert.throws(result)
})

test('package evidence binds the revision, format, actual panel choices and rollback', () => {
  const checks = []
  for (const panel of ['admin','user']) {
    for (const [mode, query, observed] of [
      ['legacy','none','legacy'], ['preview','none','legacy'], ['preview','preview','rebuilt'],
      ['new','none','rebuilt'], ['new','legacy','legacy'],
    ]) checks.push({ panel, mode, query, observed, phase:'open' })
  }
  while (checks.length < 117) checks.push({ phase:'reload' })
  const data = { revision:'abc', method:'package', fresh:true, clock:'UTC', unchanged:true, customTheme:true, writes:0, checks }
  const verify = overrides => panelResult({ ...data, ...overrides }, 'abc', 'package')
  assert.equal(verify().observations, 117)
  for (const change of [{ revision:'other' }, { method:'git' }, { writes:1 }, { checks:checks.slice(1) }]) {
    assert.throws(() => verify(change))
  }
  checks[3].observed = 'legacy'
  assert.throws(() => verify())
  const back = { install:'p12-shanghai', calendar:'Asia/Shanghai', method:'git', routes:35,
    openTab:true, preferenceRestored:true, upgradeMs:1, rollbackMs:2, restoreMs:3 }
  back.installed = { [mergedP11]: { revision:mergedP11 }, abc:{ revision:'abc' } }
  assert.equal(rollbackResult(back,'git','abc').rollbackMs, 2)
  assert.throws(() => rollbackResult(back,'git','other'))
  assert.throws(() => rollbackResult({ ...back, openTab:false }, 'git','abc'))
  assert.throws(() => rollbackResult({ ...back, rollbackMs:undefined }, 'git','abc'))
})

test('feature branches run via PR and only superseded PR runs are cancelled', () => {
  for (const name of ['frontend', 'backend']) {
    const workflow = read(`.github/workflows/${name}.yml`).replaceAll('\r\n', '\n')
    assert.match(workflow, /^  pull_request:\n(?!    )/m)
    assert.match(workflow, /^  push:\n    branches: \[develop, master\]\n(?!    )/m)
    assert.match(workflow, /^  workflow_dispatch:$/m)
    assert.ok(workflow.includes('  group: ${{ github.workflow }}-${{ github.event_name }}-${{ github.event.pull_request.number || github.run_id }}\n'))
    assert.ok(workflow.includes("  cancel-in-progress: ${{ github.event_name == 'pull_request' }}\n"))
  }
})

test('the manual matrix stays independent of the three ordinary checks', () => {
  const frontend = read('.github/workflows/frontend.yml')
  const backend = read('.github/workflows/backend.yml')
  const jobs = yaml => [...yaml.split('jobs:')[1].matchAll(/^  (\w+):/gm)].map(match => match[1])
  assert.deepEqual([...jobs(frontend), ...jobs(backend)].sort(), ['backend','build','php85'])
  assert.match(frontend, /clean_matrix:[\s\S]*?default: false/)
  assert.match(frontend, /if: github.event_name == 'workflow_dispatch' && inputs.clean_matrix\s+run: node scripts\/test-readiness.mjs matrix/)
  assert.match(frontend, /npm --prefix frontend run test:e2e -- --forbid-only/)
  assert.match(frontend, /RETAIN_REVIEWED_PACKAGES/)
})

test('the quick start and panel examples match the checkout', () => {
  const guide = read('readme.md')
  for (const file of ['docker/setup.ps1','docker/local-admin.php']) assert(guide.includes(file))
  for (const key of ['ADMIN_UI','USER_UI']) {
    assert.match(read('.env.example'), new RegExp('^' + key + '=legacy$', 'm'))
    assert(guide.includes(key))
  }
  for (const route of ['/?ui=preview#/plan','/?ui=legacy#/plan']) assert(guide.includes(route))
  assert.match(guide, /--branch develop /)
  assert.match(guide, /--user www-data app php artisan config:cache/)
  assert.match(guide, /docker compose restart app horizon scheduler/)
  assert.match(guide, /PANEL_LANGUAGE_ENABLED=true/)
  assert.match(read('config/frontend.php'), /env\('PANEL_LANGUAGE_ENABLED', false\)/)
  assert.match(read('docs/p12-readiness.md'), /test-readiness.mjs package/)
})
