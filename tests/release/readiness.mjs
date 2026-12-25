import assert from 'node:assert/strict'
import { mergedP11 } from './targets.mjs'

const expected = new Set()
for (const panel of ['admin', 'user']) for (const ui of ['legacy', 'preview']) {
  for (const locale of ['en-US', 'fa-IR', 'zh-CN', 'ru-RU']) expected.add(['P11.9', panel, ui, locale].join(' '))
}

export function matrixResult({ status, cases }) {
  assert.equal(cases.length, expected.size)
  assert.deepEqual(new Set(cases.map(item => item.title)), expected)
  let passed = 0, skipped = 0
  for (const item of cases) {
    if (item.status === 'passed' && item.attempts === 1) passed++
    if (item.status === 'skipped') skipped++
  }
  return { status, passed, skipped, failed: cases.length - passed - skipped }
}

export function panelResult(data, revision, method) {
  assert.equal(data.revision, revision)
  assert.equal(data.method, method)
  assert.equal(data.fresh, true)
  assert.equal(data.clock, 'UTC')
  assert.equal(data.customTheme, true)
  assert.equal(data.unchanged, true)
  assert.equal(data.writes, 0)
  assert.equal(data.checks.length, 117)
  for (const panel of ['admin', 'user']) for (const mode of ['legacy', 'preview', 'new']) {
    const rows = data.checks.filter(row => row.panel === panel && row.mode === mode && row.phase === 'open')
    const match = (query, observed) => rows.some(row => row.query === query && row.observed === observed)
    assert(match('none', mode === 'new' ? 'rebuilt' : 'legacy'))
    if (mode === 'preview') assert(match('preview', 'rebuilt'))
    if (mode === 'new') assert(match('legacy', 'legacy'))
  }
  return { observations: data.checks.length }
}

export function rollbackResult(data, method, revision) {
  for (const sha of [mergedP11, revision]) assert.equal(data.installed[sha].revision, sha)
  assert.equal(data.method, method)
  assert.equal(data.install, 'p12-shanghai')
  assert.equal(data.calendar, 'Asia/Shanghai')
  assert.equal(data.routes, 35)
  assert.equal(data.preferenceRestored, true)
  assert.equal(data.openTab, true)
  for (const key of ['upgradeMs', 'rollbackMs', 'restoreMs']) assert(Number.isFinite(data[key]) && data[key] >= 0)
  return { routes: data.routes, previous: mergedP11, rollbackMs: data.rollbackMs }
}
