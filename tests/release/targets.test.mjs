import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { candidate, profiles } from './targets.mjs'

const old = profiles['p8-root']
const override = profiles['p8-php85']
const record = { revision:'a'.repeat(40), full:'b'.repeat(64), assets:'c'.repeat(64),
  pin:'d'.repeat(64), lock:'1596083b0eb7d6b78d5f489d0f4e31eda10dd08266ea57ac756ffe745019477e' }

test('a single P8 revision has two independent PHP images, locks and profiles', () => {
  assert.equal(old.revision,override.revision)
  assert.equal(old.pin,override.pin)
  for (const key of ['profile','php','laravel','image','identity','lockPath','lock']) {
    assert.notEqual(old[key],override[key])
  }
})

test('P9 uses the updated root lock independently of the archived P8 PHP 8.5 override', () => {
  const next = candidate(record)
  assert.notEqual(next.lock,override.lock)
  assert.equal(next.lockPath,'composer.lock')
  assert.equal(next.php,override.php)
  assert.notEqual(next.image,override.image)
  const lock = readFileSync(new URL('../../composer.lock',import.meta.url),'utf8').replaceAll('\r\n','\n')
  assert.equal(createHash('sha256').update(lock).digest('hex'),next.lock)
})

test('the candidate record must identify a distinct commit and every digest', () => {
  assert.throws(() => candidate({...record,revision:old.revision}))
  for (const key of Object.keys(record)) {
    assert.throws(() => candidate({...record,[key]:undefined}))
    assert.throws(() => candidate({...record,[key]:'bad'}))
  }
})

test('the trusted launcher selects the candidate profile, never a package hint', () => {
  const next = candidate({...record,profile:'p8-php85',image:old.image,lockPath:override.lockPath})
  assert.equal(next.profile,'root')
  assert.equal(next.image,'v2board-p9:php85')
  assert.equal(next.lockPath,'composer.lock')
})
