import { describe, expect, it } from 'vitest'
import { formatMoney, readPlan, readPlans, readPriceConfig } from '../src/user/pages/Plans/model'
import { clearAttempt, estimate, markAttempt, readAttempt, readCoupon, readOrders, recoverTrade } from '../src/user/pages/PlanDetail/order'
import { checkoutUrl, handlingFee, readMethods, readOrder, readStatus } from '../src/user/pages/OrderDetail/model'

const plan = {id:1, name:'Basic', show:1, capacity_limit:null, month_price:1000, onetime_price:0}
const row = {plan, plan_id:1, period:'month_price', created_at:1700000000, status:0, trade_no:'TRIAL-1',total_amount:700}
const method = {id:2,payment:'Example',name:'Demo',handling_fee_percent:'2.50',handling_fee_fixed:50}

describe('subscription purchase', () => {
  it('formats the configured unit once, including zero and fractional prices', () => {
    const eur = readPriceConfig({ currency: ' EUR ', currency_symbol: '€' })
    expect(formatMoney(0, eur)).toBe('€ 0.00 EUR')
    expect(formatMoney(5, eur)).toBe('€ 0.05 EUR')
    expect(formatMoney(1050, readPriceConfig({ currency: 'CNY', currency_symbol: null }))).toBe('10.50 CNY')
    expect(formatMoney(101, readPriceConfig({ currency: 'USD', currency_symbol: 'USD' }))).toBe('1.01 USD')
    expect(formatMoney(123, readPriceConfig({ currency_symbol: '£' }))).toBe('£ 1.23')
    expect(() => readPriceConfig({ currency: [] })).toThrow()
  })

  it('distinguishes hidden plans, unlimited capacity, full plans and free periods',() => {
    const visible = readPlans([plan,{...plan,show:0,id:2},{...plan,capacity_limit:0,id:3}])
    expect(visible.map(p => p.remaining)).toEqual([null,0])
    expect(readPlan(plan).periods).toEqual([{key:'month_price',price:1000},{key:'onetime_price',price:0}])
    expect(() => readPlan({...plan,month_price:-50})).toThrow()
  })

  it('caps the displayed discount at the selected price', () => {
    const coupon = readCoupon({id:1,name:'Trial',type:1,value:1050},'SAVE')
    expect(estimate(1000,coupon,{}).discount).toBe(1000)
    expect(estimate(1000,{...coupon,type:2,value:25},{}).discount).toBe(250)
    expect(estimate(1000,undefined,{}).discount).toBe(0)
  })

  it('rounds combined discounts once and never spends more than the wallet or net price', () => {
    const coupon = readCoupon({id:1,name:'Trial',type:2,value:10},'SAVE')
    expect(estimate(12345665,coupon,{discount:10,balance:4500})).toEqual({
      member:10,discount:2469133,wallet:4500,refund:0,due:9872032,
    })
    expect(estimate(105,{...coupon,type:1},{discount:10,balance:500})).toEqual({
      member:10,discount:21,wallet:84,refund:0,due:0,
    })
    expect(estimate(105,coupon,{discount:95,balance:500})).toMatchObject({discount:105,wallet:0,due:0})
    expect(estimate(105,undefined,{discount:10,balance:-1})).toMatchObject({discount:11,wallet:0,due:94})
  })

  it('includes only the hold released when replacing one pending order', () => {
    const account = {balance:0,discount:10}
    const previous = {...row, balance_amount:4500}
    expect(estimate(12345665,undefined,account,readOrders([previous])).due).toBe(11106598)
    for (const status of [1,2,3,4]) {
      expect(estimate(12345665,undefined,account,readOrders([{...previous,status}])).wallet).toBe(0)
    }
    expect(estimate(12345665,undefined,account,readOrders([previous,previous])).wallet).toBe(0)
  })

  it('recovers only one new matching trade without storing a coupon code',() => {
    const coupon = readCoupon({id:2,type:2,name:'Trial',value:25},'SAMPLE-CODE')
    const previous = {...row,status:3,coupon_id:2}
    const current = {...row,coupon_id:2,trade_no:'TRIAL-2'}
    const marker = markAttempt(readOrders([previous]),1,'month_price',coupon)
    try {
      expect(readAttempt()).toEqual(marker)
      expect(JSON.stringify(marker)).not.toContain('SAMPLE-CODE')
      expect(recoverTrade(readOrders([previous,{...current,coupon_id:3}]),marker)).toBeUndefined()
      expect(recoverTrade(readOrders([previous,current]),marker)).toBe(current.trade_no)
      expect(recoverTrade(readOrders([current,{...current,trade_no:'TRIAL-3'}]),marker)).toBeUndefined()
    } finally { clearAttempt() }
    expect(readAttempt()).toBeNull()
  })

  it('computes fees on the outstanding amount, including half-unit rounding',() => {
    const [payment] = readMethods([method])
    expect(handlingFee(700,payment)).toBe(68)
    expect(handlingFee(1000,payment)).toBe(75)
    expect(handlingFee(0,payment)).toBe(0)
    expect(() => readMethods([method,method])).toThrow()
    expect(() => readMethods([{...method,handling_fee_fixed:-5}])).toThrow()
  })

  it('keeps the original invoice independent of changes to the plan price',() => {
    expect(readOrder({...row,plan:{...plan,month_price:5000},balance_amount:300},row.trade_no))
      .toMatchObject({amount:700,price:1000,balance:300,deposit:false})
    expect(() => readOrder(row,'OTHER')).toThrow()
    expect(() => readStatus(8)).toThrow()
    expect(readOrder({...row,plan_id:0,period:'deposit',plan:null,bounus:50},row.trade_no))
      .toMatchObject({credit:750,deposit:true})
  })

  it('rejects invalid gateway destinations', () => {
    for (const value of ['javascript:void(0)','//example.invalid','https://user@example.invalid',null,' ']) {
      expect(checkoutUrl(value)).toBeUndefined()
    }
    expect(checkoutUrl('https://gateway.invalid/pay')).toBe('https://gateway.invalid/pay')
    expect(checkoutUrl('/paytaro-qr/pay.php?uuid=test')).toBe(location.origin+'/paytaro-qr/pay.php?uuid=test')
  })
})
