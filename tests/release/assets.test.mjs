import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { checkReport } from '../../scripts/check-npm-audit.mjs'
import { classify, compareTrees, fingerprints, requireClearance, reviewGroups, verifyNotices } from '../../scripts/check-assets.mjs'

const read = file => readFileSync(new URL('../../'+file,import.meta.url), 'utf8')
const lock = JSON.parse(read('frontend/package-lock.json'))
const audit = {
  auditReportVersion:2, vulnerabilities:{},
  metadata:{dependencies:{total:Object.keys(lock.packages).length-1},
    vulnerabilities:{info:0,low:0,moderate:0,high:0,critical:0,total:0}},
}
const clean = {status:0, stdout:JSON.stringify(audit), stderr:''}

test('a complete, clean npm lock report passes', () => {
  assert.equal(checkReport(clean,lock),audit.metadata.dependencies.total)
})

test('registry and process failures never pass even with clean looking counts', () => {
  for (const fields of [{error:Error('timeout')},{signal:'SIGTERM'},{status:1},{stderr:'npm warn audit failed'},
    {stdout:'not JSON'},{stdout:'{"error":"unavailable"}'},{stdout:JSON.stringify({...audit,message:'registry down'})}])
    assert.throws(()=>checkReport({...clean,...fields},lock))
})

test('advisories, incomplete metadata and partial coverage fail', () => {
  for (const mutation of [a=>a.auditReportVersion++, a=>a.metadata.dependencies.total--,
    a=>a.metadata.vulnerabilities.low++, a=>delete a.metadata.vulnerabilities.info,
    a=>a.vulnerabilities.react={}, a=>delete a.metadata]) {
    const report = structuredClone(audit)
    mutation(report)
    assert.throws(()=>checkReport({...clean,stdout:JSON.stringify(report)},lock))
  }
})

const revision = 'a'.repeat(40)
const pin = 'b'.repeat(64)
const meta = {format:1, revision, source:{LICENSE:'file'},
  files:{'frontend-licenses.txt':'text','public/build/v2board/manifest.json':'manifest'}}
const overlay = {...meta.files, 'release.json':pin}
const full = {...meta.source,...overlay}

test('the overlay is checked independently of the full tree', () => {
  compareTrees(meta,full,overlay,revision,pin)
  for (const [a,b] of [[full,full],[full,{...overlay,'frontend-licenses.txt':'changed'}],
    [{...full,extra:'unknown'},overlay],[overlay,overlay],[full,{}]])
    assert.throws(()=>compareTrees(meta,a,b,revision,pin))
  assert.throws(()=>compareTrees(meta,full,overlay,revision,'0'.repeat(64)))
  assert.throws(()=>compareTrees(meta,full,overlay,'0'.repeat(40),pin))
})

test('unknown content does not fall into the source or build group', () => {
  for (const path of ['public/new.js','public/assets/admin/static/font.ttf','frontend/src/user/banner.png',
    'app/Payments/logo.svg','docs/unknown.woff','public/build/v2board/banner.svg','public/assets/admin/extra.css'])
    assert.throws(()=>classify(path),/Unclassified/)
  assert.equal(classify('public/theme/default/assets/images/icon/Clash For Windows.png'),'logos')
  assert.equal(classify('public/assets/admin/components.chunk.css'),'legacy-css')
  assert.equal(classify('public/paytaro-qr/widget.js'),'paytaro')
  assert.equal(classify('app/Payments/PaytaroQR.php'),'paytaro')
  assert.equal(classify('frontend/src/user/pages/OrderDetail/stripe.ts'),'remote')
})

test('the reviewed path list and file content both affect the evidence', () => {
  const a = 'public/assets/admin/umi.js'
  const b = 'public/theme/default/assets/umi.js'
  const first = fingerprints({[a]:'old',[b]:'old'})
  assert.deepEqual(first, fingerprints({[b]:'old',[a]:'old'}))
  assert.notDeepEqual(first, fingerprints({[a]:'new',[b]:'old'}))
  assert.notDeepEqual(first, fingerprints({[a]:'old'}))
  assert.notDeepEqual(fingerprints({[a]:'old'}), fingerprints({[b]:'old'}))
})

test('missing or duplicate decisions fail and a review hold blocks retention', () => {
  const rows = [{group:'logos'}]
  const line = '| logos | hold | pending |\n'
  assert.throws(()=>reviewGroups(rows,''),/Missing/)
  assert.throws(()=>reviewGroups(rows,line+line),/Duplicate/)
  const held = reviewGroups(rows,read('docs/assets.md'))
  assert(held.includes('logos'))
  assert.throws(()=>requireClearance({held}),/blocked/)
  requireClearance({held:[]})
})

test('an additional runtime dependency must be reviewed before using the six notices', () => {
  const changed = structuredClone(lock)
  changed.packages['node_modules/new-package'] = {version:'1'}
  assert.throws(()=>verifyNotices(changed,'',''),/Review changes/)
})
