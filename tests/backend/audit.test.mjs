import test from 'node:test'
import assert from 'node:assert/strict'
import { review } from '../../scripts/check-composer-audit.mjs'

const pkg = 'example/fixture'
const row = { packageName: pkg, severity: 'low', advisoryId: 'fixture' }
const lock = { packages: [{ name: pkg, version: '1' }], 'packages-dev': [] }
const baseline = {
  owner: 'maintainer', reason: 'test', expires: '2026-12-31',
  packages: { [pkg]: { version: '1', advisories: { fixture: 'low' } } },
}
const audit = change => ({ advisories: { [pkg]: [{ ...row, ...change }] }, abandoned: [] })
const run = (report, overrides = {}) => review(report, baseline, overrides.lock || lock,
  overrides.manifest || {}, overrides.date || '2026-12-16')

test('allows reviewed records and a completely clean report', () => {
  assert.equal(run(audit()).count, 1)
  assert.equal(run({ advisories: [], abandoned: [] }, { date: '2027-01-01' }).count, 0)
})
test('equal advisory counts cannot hide a new ID, increased severity or changed package', () => {
  for (const change of [{ advisoryId: 'new' }, { severity: 'high' }, { packageName: 'other' }])
    assert.throws(() => run(audit(change)), /Review required/)
  assert.throws(() => run(audit(), { lock: { ...lock, packages: [{ name: pkg, version: '2' }] } }))
})
test('fails on unreviewed abandonment, expiry, incomplete audits or suppression', () => {
  assert.throws(() => run({ ...audit(), abandoned: { [pkg]: null } }))
  assert.throws(() => run(audit(), { date: '2027-01-01' }), /expired/)
  assert.throws(() => run({}), /Incomplete/)
  assert.throws(() => run(audit(), { manifest: { config: { audit: { ignore: ['fixture'] } } } }))
})
