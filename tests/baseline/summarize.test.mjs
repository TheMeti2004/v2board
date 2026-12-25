import test from 'node:test'
import assert from 'node:assert/strict'
import { summarize } from './summarize.mjs'

const revision = 'a'.repeat(40)
function fixture() {
  const sources = {}
  for (const profile of ['fresh','p11-utc','p11-shanghai','pre-001']) {
    const utc = profile==='fresh' || profile==='p11-utc'
    const personal = profile.startsWith('p11-')
    const calendar = utc?'UTC':'Asia/Shanghai'
    const before = {calendar,worker:[calendar,calendar,'date'].join('|'),tables:profile==='pre-001'?28:29,
      jobs:0,preferences:personal?2:0,ledger:'unchanged'}
    const rows = []
    const state = {revision,profile,before,after:{...before},schema:profile==='pre-001'?'pending':'ready',
      policy:{features:{language:personal,display:personal,account:personal}}}
    if (profile==='pre-001') state.upgraded={...before,tables:29}
    sources[profile]={browser:'test',state,rows}
    for (const [panel,routes] of Object.entries({
      admin:['login','dashboard','settings','users'],user:['login','dashboard','profile','payment','purchase'],
    })) for (const name of routes) for (const ui of ['legacy','preview']) {
      const signed = personal && name!=='login'
      for (let index=1;index<=5;index++) rows.push({panel,name,ui,index,calendar,
        display:signed?'Asia/Tehran':(utc && personal?'UTC':null),
        lang:signed?(panel==='admin'?'ru-RU':'fa-IR'):'en-US',dir:signed && panel==='user'?'rtl':'ltr',
        languages:personal?4:panel==='admin'?3:7,readyMs:[150,50,100,10,250][index-1],
        jsBytes:100,cssBytes:50,sameRoute:true,bundle:ui,title:true,blank:false,overlay:false,
        cancel:'dismissed',filterAndCancelMs:10,writes:[],failures:[],notices:[],overflow:0})
    }
  }
  return sources
}

test('keeps profiles separate and computes medians, including a slow first sample',()=>{
  const sources=fixture()
  sources.fresh.rows[0].failures.push('script 404')
  const result=summarize({revision},sources)
  assert.equal(result.groups.length,72)
  assert.equal(result.groups[0].readyMs,100)
  assert.equal(result.samples,360)
  assert.equal(result.failedRequests,1)
})

for (const [reason,change] of Object.entries({
  duplicate:s=>s.fresh.rows[0].index=2,
  incomplete:s=>s.fresh.rows.pop(),
  fallback:s=>s.fresh.rows[0].bundle='preview',
  calendar:s=>s['p11-utc'].state.before.worker='Asia/Shanghai',
  revision:s=>s['p11-shanghai'].state.revision='b'.repeat(40),
  unconfirmed:s=>s.fresh.rows.find(r=>r.name==='users').cancel=null,
  ledger:s=>s['pre-001'].state.upgraded.ledger='changed',
  mixedBrowser:s=>s['p11-utc'].browser='another version',
  wrongLanguage:s=>s.fresh.rows[0].lang='ru-RU',
  wrongClock:s=>s['p11-shanghai'].rows.find(r=>r.name==='payment').display='UTC',
})) test('rejects invalid baseline: '+reason,()=>{
  const sources=fixture()
  change(sources)
  assert.throws(()=>summarize({revision},sources),assert.AssertionError)
})
