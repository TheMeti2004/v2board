import { describe, expect, it } from 'vitest'
import { bytes, dateText } from '../src/user/format'
import { destination } from '../src/user/session'
import { initialLocale } from '../src/user/i18n'
import { readSubscription } from '../src/user/pages/Dashboard/model'

describe('customer preview',() => {
  it('accepts known redirects and never leaves the application',() => {
    expect(destination('/order/1200')).toBe('/order/1200')
    expect(destination('/order/E2E-1')).toBe('/order/E2E-1')
    expect(destination('knowledge?id=18')).toBe('/knowledge?id=18')
    expect(destination('knowledge?id=18&token=x')).toBe('/dashboard')
    expect(destination('plan/0')).toBe('/dashboard')
    expect(destination('plan/42?period=onetime_price')).toBe('/plan/42?period=onetime_price')
    expect(destination('plan/42?period=onetime_price&amount=0')).toBe('/dashboard')
    expect(destination('ticket/abc')).toBe('/dashboard')
    expect(destination('profile')).toBe('/profile')
    expect(destination('/traffic/')).toBe('/traffic')
    expect(destination('traffic/?tab=month')).toBe('/traffic?tab=month')
    for (const unsafe of ['//example.invalid','/login','../order','profile?redirect=x','/node#','https://example.invalid']) {
      expect(destination(unsafe)).toBe('/dashboard')
    }
  })
  it('uses the cookie first, then the legacy language switch, then storage',() => {
    expect(initialLocale('foo=bar; i18n=zh-TW','en-US','ja-JP')).toBe('zh-TW')
    expect(initialLocale('i18n=fa-IR','fa-IR','en-US')).toBe('fa-IR')
    expect(initialLocale('i18n=bogus','fa-IR','zh-TW')).toBe('zh-CN')
    expect(initialLocale('','vi-VN','fr-FR')).toBe('vi-VN')
    expect(initialLocale('',null,'fa-IR')).toBe('fa-IR')
    expect(initialLocale('',null,'en-GB')).toBe('en-US')
  })
  it('keeps strict legacy 1024 thresholds and rounds after conversion',() => {
    expect([1.5,-1].map(bytes)).toEqual(['1.00 B','0'])
    expect([0,1024,1025,2**20,2**30,2**40].map(bytes)).toEqual([
      '0.00 B','1024.00 B','1.00 KB','1024.00 KB','1024.00 MB','1024.00 GB',
    ])
  })
  it('formats dates at local midnight and year boundaries',() => {
    const jan = new Date(2027,0,1).getTime() / 1000
    expect(dateText(jan,'/')).toBe('2027/01/01')
    expect(dateText(jan-1,'/')).toBe('2026/12/31')
  })
  it('distinguishes no plan, exhausted transfer and invalid subscription data',() => {
    expect(readSubscription({plan_id:null}).plan).toBeNull()
    const sample = {plan_id:1, plan:{id:1,name:'Sample'}, u:100, d:200, transfer_enable:300, expired_at:null}
    expect(readSubscription(sample).plan?.rate).toBe(100)
    expect(() => readSubscription({...sample,plan_id:2})).toThrow()
  })
})
