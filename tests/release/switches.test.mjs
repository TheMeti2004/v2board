import test from 'node:test'
import assert from 'node:assert/strict'
import { checkSwitch, traffic } from './switches.mjs'

const previous = '1'.repeat(40), candidate = '2'.repeat(40), hash = 'a'.repeat(64)
const queueNames = ['default','order_handle','traffic_fetch','stat','send_email','send_email_mass','send_telegram']
const workers = Object.fromEntries(queueNames.map(name=>['redis:'+name,1]))
const record = revision=>({revision,lock:hash,pin:hash,full:hash,assets:hash})
const pair = {fallback:record(previous),target:record(candidate)}
const ledger = i=>({masters:1,remaining:0,workers:{...workers},schedule:hash,usage:hash,schedulers:1,
  paid:1500+500*i,wallet:500+500*i,pending:700,cancelled:0})
const fixture = profile=>{
  const fresh = profile==='fresh'
  const modes = [['legacy','legacy'],['new','legacy'],['legacy','legacy'],['legacy','new'],['new','new']]
  const stages = modes.map((_,i)=>'stage-'+i)
  const labels = ['initial',...(fresh ? [] : ['upgradeMs']),...stages,'rollbackMs','restoreMs']
  const backups = ['start','before-rollback']
  if (profile==='older') backups.unshift('before-001')
  return {
    install:'p12-'+profile,method:'git',calendar:fresh || profile==='utc' ? 'UTC' : 'Asia/Shanghai',
    installed:{[previous]:record(previous),[candidate]:record(candidate)},
    routes:35,openTab:true,preferenceRestored:true,elapsedMs:100,rollbackMs:10,restoreMs:12,
    ticketReads:[3,4,5],upgradeMs:10,
    upgrade001:['pending','ready','ready'],
    rejections:['rollback pin','rollback calendar','rollback source','candidate calendar',
      'extra .env','php','revision','pin','installed.json','installed.php','permissions','parent traversal',
      'missing views','wrong views','linked views','asset','manifest','source'],
    switches:modes.map(([admin,user])=>({admin,user,healthy:true,revision:candidate})),
    backups:backups.map(label=>({label,revision:fresh||label==='before-rollback'?candidate:previous,
      database:hash,settings:hash})),
    preferences:Object.fromEntries(['original',...stages,'upgrade','refused','rollback','return'].map(k=>[k,hash])),
    orders:{created:hash,refused:hash,rollback:hash,return:hash},
    ledger:labels.map((label,i)=>({...ledger(i),label,cancelled:i>=labels.length-2?1:0})),
  }
}

test('each switch profile requires its own calendar, backups and return path',()=>{
  for (const profile of ['fresh','utc','shanghai','older']) {
    const data=fixture(profile)
    checkSwitch(data,'git',profile,pair)
    assert.throws(()=>checkSwitch(data,'package',profile,pair))
    data.backups.shift()
    assert.throws(()=>checkSwitch(data,'git',profile,pair))
  }
})

test('incomplete rollout, drift and failed recovery are rejected',()=>{
  for (const mutate of [
    d=>d.switches.splice(2,1), d=>d.switches[1].user='new', d=>d.switches[0].healthy=false,
    d=>d.upgrade001.pop(), d=>d.calendar='UTC', d=>d.openTab=false, d=>d.rejections.shift(),
    d=>d.ticketReads[1]=0, d=>d.restoreMs=-1, d=>d.upgradeMs=undefined,
    d=>d.ledger[3].workers['redis:stat']++, d=>d.ledger[2].masters++, d=>d.ledger[1].schedulers++,
    d=>d.ledger[4].remaining++, d=>d.ledger[6].paid++, d=>d.ledger[7].usage='c'.repeat(64),
    d=>d.ledger[1].schedule='b'.repeat(64), d=>d.orders.rollback=null, d=>delete d.preferences['stage-1'],
    d=>d.installed[previous].assets='c'.repeat(64), d=>d.backups[0].database='',
  ]) {
    const data=fixture('older')
    mutate(data)
    assert.throws(()=>checkSwitch(data,'git','older',pair))
  }
})

test('a different rejection or a duplicate cannot replace or extend the required set',()=>{
  const data=fixture('fresh')
  data.rejections.reverse()
  checkSwitch(data,'git','fresh',pair)
  assert.throws(()=>checkSwitch({...data,rejections:[...data.rejections,'asset']},'git','fresh',pair))
  data.rejections[data.rejections.indexOf('asset')]='unrelated'
  assert.throws(()=>checkSwitch(data,'git','fresh',pair))
})

test('the 5% drill preserves the measured wallet and restores all original sessions',()=>{
  const data = {previous,candidate,result:'injected discrepancy stopped at 5%, rollback verified',
    installed:fixture('shanghai').installed,
    restored:{sessions:20,revision:previous,ledger:true},
    rows:[0,5].map((percent,i)=>({percent,candidate:percent,requests:100,unexpected:0,logins:20,healthy:true,
      ledger:{...ledger(i),emails:i+1,waitMs:{order_handle:2000,send_email:2100}}}))}
  assert.deepEqual(traffic(data,pair,true),[0,5])
  for (const mutate of [d=>d.rows.push({percent:25}),d=>d.rows[1].ledger.wallet++,d=>d.restored.sessions--,
    d=>d.installed[previous].pin='f'.repeat(64),d=>d.installed[candidate].full='c'.repeat(64),
    d=>d.restored.revision=candidate,d=>d.rows[1].healthy=false,d=>d.rows[1].ledger.remaining++]) {
    const copy=structuredClone(data)
    mutate(copy)
    assert.throws(()=>traffic(copy,pair,true))
  }
  assert.throws(()=>traffic(data,pair,false))
})
