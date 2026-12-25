// Strictly aggregate one clean run. Do not mix partial results from different builds.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { pathToFileURL } from 'node:url'

const profiles = ['fresh','p11-utc','p11-shanghai','pre-001']
const routes = ['admin/login','user/login','admin/dashboard','user/dashboard','user/purchase',
  'user/payment','user/profile','admin/settings','admin/users']
const median = values => values.slice().sort((a,b)=>a-b)[Math.floor(values.length/2)]

export function summarize(metadata,sources) {
  assert.match(metadata.revision,/^[0-9a-f]{40}$/)
  const groups = []
  const browsers = new Set()
  for (const profile of profiles) {
    const {state,rows,browser} = sources[profile]
    const personal = profile.startsWith('p11-')
    const utc = profile==='fresh' || profile==='p11-utc'
    assert.equal(state.schema,profile==='pre-001'?'pending':'ready')
    assert.deepEqual(state.policy.features,{language:personal,display:personal,account:personal})
    assert.equal(state.before.calendar,utc?'UTC':'Asia/Shanghai')
    assert.equal(state.profile,profile)
    assert.equal(state.revision,metadata.revision)
    assert.equal(state.before.tables,profile==='pre-001'?28:29)
    assert.equal(state.before.preferences,profile.startsWith('p11-')?2:0)
    assert.equal(state.before.jobs,0)
    assert(state.before.worker.startsWith(state.before.calendar+'|'+state.before.calendar+'|'))
    assert.deepEqual(state.after,state.before)
    if(profile==='pre-001') assert.deepEqual(state.upgraded,{...state.before,tables:29})
    assert(browser)
    browsers.add(browser)
    assert.equal(rows.length,90)
    for(const name of routes) for(const ui of ['legacy','preview']){
      const series=rows.filter(r=>r.panel+'/'+r.name===name && r.ui===ui)
      assert.deepEqual(series.map(r=>r.index),[1,2,3,4,5],profile+' '+name+' '+ui)
      for(const row of series) {
        assert(row.sameRoute && row.bundle===ui && !row.blank && !row.overlay && row.title)
        assert(row.jsBytes>0 && row.cssBytes>0 && row.readyMs>0)
        assert.equal(row.calendar,state.before.calendar)
        const signed = personal && row.name!=='login'
        assert.equal(row.lang,signed?(row.panel==='admin'?'ru-RU':'fa-IR'):'en-US')
        assert.equal(row.dir,row.lang==='fa-IR'?'rtl':'ltr')
        assert.equal(row.display,signed?'Asia/Tehran':(utc && personal?'UTC':null))
        if (row.name==='login') assert.equal(row.languages,personal?4:row.panel==='admin'?3:7)
        assert.equal(row.writes.length,0)
        if(name==='admin/users') assert.equal(row.cancel,'dismissed')
      }
      const metric = key => median(series.map(r=>r[key]))
      groups.push({profile,name,ui,lang:series[0].lang,dir:series[0].dir,display:series[0].display,
        languages:series[0].languages,readyMs:metric('readyMs'),jsBytes:metric('jsBytes'),cssBytes:metric('cssBytes'),
        minMs:Math.min(...series.map(r=>r.readyMs)),maxMs:Math.max(...series.map(r=>r.readyMs)),
        filterAndCancelMs:metric('filterAndCancelMs'),failures:series.flatMap(r=>r.failures).length,
        notices:series.flatMap(r=>r.notices).length,overflow:Math.max(...series.map(r=>r.overflow))})
    }
  }
  assert.equal(browsers.size,1)
  const report = {revision:metadata.revision,chrome:[...browsers][0],samples:groups.length*5,
    failedRequests:groups.reduce((total,row)=>total+row.failures,0),
    notices:groups.reduce((total,row)=>total+row.notices,0),
    overflow:groups.filter(row=>row.overflow).length,groups}
  return report
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = resolve(process.argv[2] || '')
  const metadata = JSON.parse(readFileSync(join(dir,'run.json'),'utf8'))
  const sources = Object.fromEntries(profiles.map(profile=>{
    const read = name => readFileSync(join(dir,profile,name),'utf8').trim()
    return [profile,{
      state:JSON.parse(read('state.json')),browser:read('browser.txt'),
      rows:read('samples.jsonl').split(/\r?\n/).map(line=>JSON.parse(line)),
    }]
  }))
  const report=summarize(metadata,sources)
  const {groups}=report
  writeFileSync(join(dir,'summary.json'),JSON.stringify(report,null,2)+'\n')
  console.log(report.samples+' cold navigations, '+groups.length+' groups, '+report.failedRequests+
    ' failed requests, '+report.notices+' console notices, '+report.overflow+' overflow groups.')
  for(const row of groups) if(row.failures||row.notices||row.overflow) console.log(row.profile,row.name,row.ui)
  if(report.failedRequests || report.notices || report.overflow) process.exitCode=1
}
