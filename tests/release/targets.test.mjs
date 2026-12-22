import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { candidate, profiles, mergedP11, p12Targets } from './targets.mjs'

const old = profiles['p8-root']
const override = profiles['p8-php85']
const record = { revision:'a'.repeat(40), full:'b'.repeat(64), assets:'c'.repeat(64),
  pin:'d'.repeat(64), lock:'1387df33deb72bf556fe76af6a3b5a0cd8a8a14defa52fe0213ad808df533c85' }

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

const p11 = { revision:mergedP11, pin:'1'.repeat(64), full:'2'.repeat(64), assets:'3'.repeat(64),
  lock:'1596083b0eb7d6b78d5f489d0f4e31eda10dd08266ea57ac756ffe745019477e' }

test('P12 accepts the merged P11 release with independent pins on the same PHP stack', () => {
  const {fallback,target} = p12Targets(p11,record)
  assert.equal(fallback.revision,'e58b6dc32a17ff32266ec92d43b447abd781e69e')
  assert.equal(target.revision,record.revision)
  assert.notEqual(fallback.lock,target.lock)
  assert.throws(()=>p12Targets({...p11,lock:target.lock},record),/Wrong P11 lock/)
  assert.equal(fallback.image,target.image)
  assert.equal(fallback.profile,'root')
  assert.notEqual(fallback.pin,target.pin)
})

test('P12 refuses the unmerged feature, P10 backport, P8, wrong lock or swapped inputs', () => {
  for (const revision of ['c159a09e8b8dd1f61e837c5ebbbada98a5b89fce',
    'f41ff8d809dc0c8d1a6ca26fedd443f62d22eccc',old.revision]) {
    assert.throws(()=>p12Targets({...p11,revision},record))
  }
  assert.throws(()=>p12Targets({...p11,lock:override.lock},record),/Wrong P11 lock/)
  assert.throws(()=>p12Targets(record,p11),/merged P11/)
  assert.throws(()=>p12Targets(p11,{...record,revision:mergedP11}),/separately/)
})

test('P12 refuses missing, duplicated or cross-wired archive hashes', () => {
  for (const key of ['pin','assets','full']) {
    assert.throws(()=>p12Targets({...p11,[key]:null},record))
    for (const value of [p11.full,p11.assets,p11.pin]) {
      assert.throws(()=>p12Targets(p11,{...record,[key]:value}),/independent/)
    }
  }
  assert.throws(()=>p12Targets(p11,{...record,assets:record.full}),/independent/)
})
