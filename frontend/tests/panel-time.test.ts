import { afterEach, expect, it, vi } from 'vitest'
import { clock } from '../src/shared/time'
import { browserTimestamp, timestamp } from '../src/admin/pages/Orders/model'
import { orderTime } from '../src/user/pages/Orders/time'
import { dateText } from '../src/user/format'
import { makeDraft as couponDraft, validate as coupon } from '../src/admin/pages/Coupons/model'
import { makeDraft as cardDraft, validate as card } from '../src/admin/pages/GiftCards/model'

const instant = 1797627600
const ny = 'America/New_York'
const display: PanelDisplay = {timeZone:'UTC',hourCycle:'h23',dateFormat:'YMD',calendar:'gregory'}
afterEach(() => vi.unstubAllGlobals())

it.each([
  ['UTC','2026-12-18T21:00:00'],
  ['Asia/Tehran','2026-12-19T00:30:00'],
  ['Asia/Shanghai','2026-12-19T05:00:00'],
  ['Asia/Kathmandu','2026-12-19T02:45:00'],
  [ny,'2026-12-18T16:00:00'],
])('round trips the same second in %s', (zone, local) => {
  expect(clock.wall(instant,zone)).toBe(local)
  expect(clock.candidates(local,zone).map(c => c.seconds)).toEqual([instant])
  expect(clock.format(instant,'full',{ ...display,timeZone:zone })).toBe(local.replace('T',' ')+' '+zone)
  expect(clock.candidates(clock.wall(instant+47,zone),zone)[0]?.seconds).toBe(instant+47)
})

it('rejects gaps, skipped days, invalid Gregorian dates and implicit zones', () => {
  expect(clock.candidates('2026-03-08T02:30',ny)).toEqual([])
  expect(clock.candidates('2011-12-30T12:00','Pacific/Apia')).toEqual([])
  expect(clock.candidates('2026-02-29T00:00','UTC')).toEqual([])
  expect(clock.candidates('2028-02-29T00:00','UTC')).toHaveLength(1)
  expect(clock.candidates('2026-12-31T23:59Z',ny)).toEqual([])
  expect(clock.candidates('2026-12-31T24:00',ny)).toEqual([])
  expect(clock.candidates('1970-01-01T00:00','UTC')[0]?.seconds).toBe(0)
  expect(clock.wall(NaN,ny)).toBe('')
})

it('distinguishes both copies of a repeated hour and half-hour transitions', () => {
  const values = clock.candidates('2026-11-01T01:30',ny)
  expect(values).toEqual([{seconds:1793511000,label:'UTC-04:00'},{seconds:1793514600,label:'UTC-05:00'}])
  for (const {seconds,label} of values) {
    expect(clock.format(seconds,'full',{ ...display,timeZone:ny })).toBe('2026-11-01 01:30:00 America/New_York ('+label+')')
  }
  expect(clock.candidates('2026-04-05T01:45','Australia/Lord_Howe').map(c=>c.label)).toEqual(['UTC+11:00','UTC+10:30'])
  expect(clock.candidates('2026-10-04T02:15','Australia/Lord_Howe')).toEqual([])
})

it.each([['2026-03-08', 23], ['2026-11-01', 25], ['2028-02-29', 24]] as const)(
  'filters the entire local day %s with an exclusive upper bound', (day,hours) => {
    const [start,end] = clock.dayBounds(Date.parse(day+'T14:00Z') / 1000,ny)
    expect(end-start).toBe(hours*3600)
    expect(clock.wall(start,ny)).toBe(day+'T00:00:00')
    expect(clock.wall(end-1,ny)).toBe(day+'T23:59:59')
    expect(clock.wall(end,ny).slice(0,10)).not.toBe(day)
  })

it('keeps report days and export naming independent of the displayed instant and language', () => {
  const file = browserTimestamp(instant)
  vi.stubGlobal('settings',{preferences:{operationalTimeZone:'Asia/Shanghai'}})
  vi.stubGlobal('panelPreferences',{display:()=>({...display,hourCycle:'h12',dateFormat:'DMY'})})
  for (const locale of ['en-US','fa-IR','ru-RU','zh-CN']) {
    vi.stubGlobal('adminI18n',{locale})
    expect(timestamp(instant,true)).toBe('18-12-2026 09:00:00 PM UTC')
    expect(orderTime(instant)).toBe(timestamp(instant,true))
    expect(dateText(instant,'/','report')).toBe('19-12-2026 Asia/Shanghai')
    expect(browserTimestamp(instant)).toBe(file)
  }
  expect(clock.format(instant,'full',{...display,timeZone:'Asia/Tehran',dateFormat:'MDY',hourCycle:'h12'}))
    .toBe('12-19-2026 12:30:00 AM Asia/Tehran')
  expect(clock.format(43200,'full',{...display,hourCycle:'h12'})).toBe('1970-01-01 12:00:00 PM UTC')
})

it('keeps both validity instants, rejects unresolved or reversed ranges, and never modifies the amount', () => {
  vi.stubGlobal('adminI18n',{t:(key:string)=>key,locale:'en-US'})
  const original = {id:1,name:'Sample',code:'X',type:1 as const,value:899,started_at:1793511000,ended_at:1793514600,
    limit_use:1,limit_use_with_user:null,limit_period:[],limit_plan_ids:[],show:true,plan_id:null}
  const a = couponDraft(original), b = cardDraft(original)
  const expected = {value:899,started_at:original.started_at,ended_at:original.ended_at}
  expect(coupon(a,1).payload).toMatchObject(expected)
  expect(card(b,new Map(),1).fields).toMatchObject(expected)
  for (const ended_at of ['!2026-11-01T01:30','!2026-03-08T02:30',String(original.started_at-1)]) {
    expect(coupon({...a,ended_at},1).payload).toBeNull()
    expect(card({...b,ended_at},new Map(),1).errors.ended_at).toBeTruthy()
  }
})
