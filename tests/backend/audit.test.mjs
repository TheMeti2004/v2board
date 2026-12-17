import test from 'node:test'
import assert from 'node:assert/strict'
import { audit, checkPolicy, review } from '../../scripts/check-composer-audit.mjs'

const clean = { advisories: [], abandoned: [], filter: [], cooldown: [] }
const result = (report = clean) => ({ status: 0, stdout: JSON.stringify(report), stderr: '' })

test('accepts a complete clean Composer 2.11 report', () => {
  review(result())
})

test('rejects every advisory, abandoned package and policy finding even on exit zero', () => {
  const advisory = { packageName: 'example/library', advisoryId: 'fixture', severity: 'low' }
  for (const [key, value] of Object.entries({
    advisories: { 'example/library': [advisory] },
    abandoned: { 'example/library': null },
    'ignored-advisories': { 'example/library': [advisory] },
    filter: ['blocked'], cooldown: ['too-new'], unknown: [],
  })) {
    assert.throws(() => review(result({ ...clean, [key]: value })), /Unexpected Composer audit/)
  }
})

test('missing fields, malformed JSON and invalid section types are failures', () => {
  for (const key of Object.keys(clean)) {
    for (const value of [undefined, null, false, {}, '']) {
      assert.throws(() => review(result({ ...clean, [key]: value })))
    }
  }
  for (const stdout of ['', '{', 'null', '[]', '{}', 'offline']) {
    assert.throws(() => review({ ...result(), stdout }))
  }
})

test('network failures, partial results and nonzero exits never pass with a clean payload', () => {
  for (const failure of [{status: 1}, {status: 2}, {status: null}, {signal: 'SIGTERM'},
    {error: Error('timeout')}, {stderr: 'Registry unavailable, using cached data'}]) {
    assert.throws(() => review({ ...result(), ...failure }))
  }
})

test('rejects disabled sources and local advisory suppression', () => {
  const repositories = { packagist: { type: 'composer', url: 'https://packagist.org' } }
  checkPolicy({ repositories })
  for (const config of [{ audit: { ignore: ['fixture'] } }, { policy: {} }]) {
    assert.throws(() => checkPolicy({ repositories, config }), /policy/)
  }
  for (const packagist of [false, { ...repositories.packagist, only: ['example/*'] },
    { type: 'composer', url: 'https://example.test' }]) {
    assert.throws(() => checkPolicy({ repositories: { packagist } }), /Packagist/)
  }
})

test('each mode runs a separate uncached locked audit against read-only root files', () => {
  for (const mode of ['development', 'production']) {
    let calls = 0
    audit(mode, (command, args) => {
      calls++
      assert.equal(command, 'docker')
      for (const option of ['--locked','--no-cache','--abandoned=fail','--no-plugins','--no-scripts','--format=json']) {
        assert(args.includes(option))
      }
      assert.equal(args.includes('--no-dev'), mode === 'production')
      assert.equal(args.filter(arg => arg.endsWith(',readonly')).length, 2)
      return result()
    })
    assert.equal(calls, 1)
    assert.throws(() => audit(mode, () => ({ ...result(), status: 1 })), /failed/)
  }
  assert.throws(() => audit('unknown'), /Choose/)
})
