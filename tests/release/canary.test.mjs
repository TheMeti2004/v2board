import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assess } from './canary.mjs'

const baseline = {percent:0, requests:100, candidate:0, unexpected:0, logins:20,
  ledger:{emails:1, wallet:500, paid:1500, pending:700, cancelled:0,
    waitMs:{order_handle:2000, send_email:1000}}}

test('each cohort step preserves the ledger with no login or HTTP errors',()=>{
  for (const [i, percent] of [0,5,25,50,100].entries()) {
    const row = structuredClone(baseline)
    row.percent = row.candidate = percent
    row.ledger.emails += i
    row.ledger.wallet += 500*i
    row.ledger.paid += 500*i
    assess(row,baseline,i)
  }
})

test('incomplete traffic, failed login, unexpected response or wrong pool stops promotion',()=>{
  for (const change of [{requests:99},{logins:19},{unexpected:1},{candidate:1},{percent:5}])
    assert.throws(()=>assess({...baseline,...change},baseline,0))
})

test('a single missing message or one-unit ledger difference stops promotion',()=>{
  for (const change of [{emails:0},{wallet:501},{paid:1499},{pending:0},{cancelled:1}]) {
    const ledger = {...baseline.ledger,...change}
    assert.throws(()=>assess({...baseline,ledger},baseline,0))
  }
})

test('both queue budgets reject missing, negative and slow measurements',()=>{
  for (const name of ['order_handle','send_email']) {
    const row = structuredClone(baseline)
    const budget = name === 'order_handle' ? 6000 : 5000
    row.ledger.waitMs[name] = budget
    assess(row,baseline,0)
    for (const value of [undefined, NaN, -1, budget+1, 30000]) {
      row.ledger.waitMs[name] = value
      assert.throws(()=>assess(row,baseline,0))
    }
  }
})
