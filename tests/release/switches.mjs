import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { assess } from './canary.mjs'
import { p12Targets } from './targets.mjs'

const read = file => JSON.parse(readFileSync(file, 'utf8'))
const digest = value => assert.match(value, /^[a-f0-9]{64}$/)
const stages = [['legacy','legacy'],['new','legacy'],['legacy','legacy'],['legacy','new'],['new','new']]
const queues = ['default','order_handle','traffic_fetch','stat','send_email','send_email_mass','send_telegram']
function workers(row) {
  assert.equal(row.masters, 1)
  assert.equal(row.remaining, 0)
  assert.deepEqual(row.workers, Object.fromEntries(queues.map(q => ['redis:'+q,1])))
}

function verifyBuilds(data, {fallback,target}) {
  for (const record of [fallback,target]) {
    const installed = data.installed[record.revision]
    for (const key of ['revision','pin','full','assets','lock']) assert.equal(installed[key], record[key])
  }
}

export function traffic(data, pair, drill) {
  const previous = pair.fallback.revision
  assert.equal(data.previous, previous)
  assert.equal(data.candidate, pair.target.revision)
  verifyBuilds(data,pair)
  assert.equal(data.rows.length, drill ? 2 : 5)
  assert.equal(data.result, drill ? 'injected discrepancy stopped at 5%, rollback verified' : 'passed')
  for (const [i,row] of data.rows.entries()) {
    assess(row, data.rows[0], i)
    assert.equal(row.healthy, true)
    workers(row.ledger)
  }
  if (drill) assert.deepEqual(data.restored, {sessions:20, ledger:true, revision:previous})
  return data.rows.map(row => row.percent)
}

export function checkSwitch(data, method, profile, {fallback, target}) {
  const fresh = profile === 'fresh'
  assert.equal(data.install, 'p12-'+profile)
  assert.equal(data.method, method)
  assert.equal(data.calendar, fresh || profile === 'utc' ? 'UTC' : 'Asia/Shanghai')
  verifyBuilds(data,{fallback,target})
  assert.equal(data.routes, 35)
  assert.equal(data.ticketReads.length,3)
  assert(data.ticketReads.every(n=>Number.isInteger(n) && n>1))
  assert.equal(data.openTab, true)
  assert.equal(data.preferenceRestored, true)
  // Fresh installs exercise rollback before the candidate rejection cases.
  assert.deepEqual([...data.rejections].sort(), [
    'extra .env','php','revision','pin','installed.json','installed.php','permissions','parent traversal',
    'missing views','wrong views','linked views','asset','manifest','source','candidate calendar',
    'rollback pin','rollback calendar','rollback source',
  ].sort())
  assert.deepEqual(data.switches, stages.map(([admin,user]) => ({admin,user,healthy:true,revision:target.revision})))
  const labels = stages.map((_,i) => 'stage-'+i)
  const backups = ['start','before-rollback']
  if (profile === 'older') {
    assert.deepEqual(data.upgrade001, ['pending','ready','ready'])
    backups.unshift('before-001')
  }
  assert.deepEqual(data.backups.map(row=>row.label), backups)
  for (const row of data.backups) {
    assert.equal(row.revision, fresh || row.label === 'before-rollback' ? target.revision : fallback.revision)
    digest(row.database)
    digest(row.settings)
  }
  for (const [field, keys] of [
    ['preferences',['original',...labels,'upgrade','refused','rollback','return']],
    ['orders',['created','refused','rollback','return']],
  ]) {
    digest(data[field][keys[0]])
    for (const key of keys) assert.equal(data[field][key], data[field][keys[0]])
  }
  assert.deepEqual(data.ledger.map(row=>row.label),
    ['initial',...(fresh ? [] : ['upgradeMs']),...labels,'rollbackMs','restoreMs'])
  for (const [i,row] of data.ledger.entries()) {
    workers(row)
    assert.equal(row.schedulers,1)
    for (const field of ['usage','schedule']) {
      digest(row[field])
      assert.equal(row[field],data.ledger[0][field])
    }
    assert.equal(row.wallet,(i+1)*500)
    assert.equal(row.paid,1000+row.wallet)
    assert.equal(row.pending,700)
    assert.equal(row.cancelled,i >= data.ledger.length-2 ? 1 : 0)
  }
  for (const key of ['elapsedMs','rollbackMs','restoreMs']) assert(Number.isFinite(data[key]) && data[key]>0)
  if (!fresh) assert(Number.isFinite(data.upgradeMs) && data.upgradeMs>0)
  return {method,profile,calendar:data.calendar,elapsedMs:data.elapsedMs,rollbackMs:data.rollbackMs,
    restoreMs:data.restoreMs,routes:data.routes,ticketReads:data.ticketReads.reduce((a,b)=>a+b),
    checkpoints:data.ledger.length,backups:backups.length}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [dir, old, next] = process.argv.slice(2)
  const pair = p12Targets(read(old),read(next))
  const previous = pair.fallback.revision, candidate = pair.target.revision
  const trials = []
  for (const profile of ['fresh','utc','shanghai','older']) for (const method of ['package','git']) {
    const data = read(join(dir,profile,method+'-p12-'+profile,method+'.json'))
    trials.push(checkSwitch(data,method,profile,pair))
  }
  const distribution = name => traffic(read(join(dir,name,'package-p12-shanghai','canary.json')),
    pair,name==='stop')
  console.log(JSON.stringify({previous,candidate,trials,progressive:distribution('progressive'),stop:distribution('stop')},null,2))
}
