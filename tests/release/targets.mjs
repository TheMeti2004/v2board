import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const p8 = {
  revision: 'b5dfb28206685a86790cd117846b4f1cfe38c269',
  pin: '654abdf48832eacc9af2e4b62fb201cdfefb1883a1a2d2738a9de7d34ffb1dc6',
  full: 'eca18ca2dea75873ac5d84e72bae2bf110d6dda35a370902db1fe9f733787efc',
  assets: '7c064b4a456567e1634edeba904d30d7ba2cf984333688a28ac81acd38f039d1',
}
export const profiles = {
  'p8-root': { ...p8, profile:'root', php:'8.2.36', laravel:'8.83.29', lockPath:'composer.lock',
    lock:'9aa9d5abf8146adefcabc0b9e60d02bfebda155ee7bf8b598379340605cbd060', image:'v2board-local:dev',
    identity:'sha256:60c5d8a2ad9f37079efa9239a9631c759b2e519fd812dbb34d6eaf2709c8ea93' },
  'p8-php85': { ...p8, profile:'p8-php85', php:'8.5.13', laravel:'13.47.0', lockPath:'docker/php85/composer.lock',
    lock:'ea3c89a47df3a2bebfea4ecb8386c393d600d3fcd320def3f21739234e33e50a', image:'v2board-upgrade:php85',
    identity:'sha256:0603cb99071847345b83f8904c672ca6d52dad7f80eb09ab4e4327cb46fa8063' },
}
export function candidate(record) {
  const {revision,pin,full,assets,lock} = record
  assert.match(revision,/^[0-9a-f]{40}$/)
  assert.notEqual(revision,p8.revision)
  for (const digest of [pin,full,assets,lock]) assert.match(digest,/^[0-9a-f]{64}$/)
  return {revision,pin,full,assets,lock,profile:'root',php:'8.5.13',laravel:'13.47.0',
    lockPath:'composer.lock',image:'v2board-p9:php85'}
}
// Both P12 profiles start from the merged P11 release, never its pre-merge tip
// or the calendar-only backport used in the historical P11 upgrade trial.
export const mergedP11 = 'e58b6dc32a17ff32266ec92d43b447abd781e69e'
export function p12Targets(previous, next) {
  const fallback = candidate(previous)
  const target = candidate(next)
  assert.equal(fallback.revision, mergedP11, 'Expected merged P11 as rollback target')
  assert.equal(fallback.lock, '1596083b0eb7d6b78d5f489d0f4e31eda10dd08266ea57ac756ffe745019477e',
    'Wrong P11 lock')
  assert.notEqual(fallback.revision, target.revision, 'Build the P12 candidate separately')
  // The Composer lock and hashed frontend chunks can legitimately be identical.
  const hashes = [fallback,target].flatMap(t => [t.pin,t.full,t.assets])
  assert.equal(new Set(hashes).size, hashes.length, 'Expected independent release and archive digests')
  return {fallback,target}
}

const digest = data => createHash('sha256').update(data).digest('hex')
export function stageInput(target, dir, input, cwd) {
  const {revision,lockPath,lock,pin,image} = target
  const git = (...args) => execFileSync('git',['-c','core.autocrlf=false','-c','core.eol=lf',...args],{cwd})
  assert.equal(digest(git('show',revision+':'+lockPath)),lock,'Unrecognized dependency lock')
  const identity = execFileSync('docker',['image','inspect','--format','{{.Id}}',image],{encoding:'utf8'}).trim()
  assert.match(identity,/^sha256:[a-f0-9]{64}$/)
  if (target.identity) assert.equal(identity,target.identity,'Unexpected archived P8 image')
  assert.equal(readFileSync(join(dir,'release.sha256'),'utf8').trim(),pin,'Wrong build pin')
  for (const suffix of ['', '-assets']) {
    const name = 'v2board-'+revision+suffix+'.tar.gz'
    const copy = join(input,revision+suffix+'.tar.gz')
    copyFileSync(join(dir,name),copy)
    assert.equal(digest(readFileSync(copy)),suffix ? target.assets : target.full,'Wrong archive: '+name)
  }
  git('archive','--format=tar','--output='+join(input,revision+'.tar'),revision)
  writeFileSync(join(input,revision+'.pin'),pin)
  writeFileSync(join(input,revision+'.profile'),target.profile)
  const data = {...target,identity}
  writeFileSync(join(input,revision+'.json'),JSON.stringify(data))
  return data
}
