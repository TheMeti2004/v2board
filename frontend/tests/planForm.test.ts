import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { makeDraft, validateDraft } from '../src/admin/pages/Plans/planFormModel'
import { fetchRows, priceKeys, type Plan, type PlanData } from '../src/admin/pages/Plans/planApi'
import { failure } from '../src/admin/pages/Plans/messages'

const plan: Plan = {
  id: 8, groupId: 7, name: 'اشتراک A', count: 2, sort: 2, show: true, renew: false,
  content: 'Keep', transfer: 80, deviceLimit: 5, speedLimit: 300, capacityLimit: null,
  resetMethod: 0, prices: priceKeys.map((key, index) => ({key, amount: index * 525})),
}
const data: PlanData = {
  email: 'demo@example.test', currency: 'EUR', symbol: '€',
  plans: [plan], groupNames: new Map([[7, 'آزمایشی']]),
}
beforeEach(() => {
  vi.stubGlobal('adminI18n', {locale:'fa-IR', t: (key:string) => key})
  vi.stubGlobal('settings', {secure_path:'test-admin'})
})
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('round trips the full record, excluding read-only data and flags', () => {
  const draft = makeDraft(plan)
  expect(draft).toMatchObject({name:'اشتراک A', reset_traffic_method:'0', month_price:'0',
    quarter_price:'5.25', device_limit:'5', speed_limit:'300', force_update:false})
  const {payload} = validateDraft(draft,data,plan)
  expect(payload).toEqual({id:8, name:plan.name, content:'Keep', group_id:7, transfer_enable:80,
    speed_limit:300, device_limit:5, capacity_limit:null, reset_traffic_method:0,
    ...Object.fromEntries(plan.prices.map(p => [p.key,p.amount])),
  })
})

it('never guesses the group or enables subscriber updates for a new plan', () => {
  const draft = makeDraft()
  expect(validateDraft(draft,data).errors).toMatchObject({
    name: expect.any(String), transfer_enable: expect.any(String), group_id: expect.any(String),
  })
  const filled = { ...draft, name:'  Starter ', transfer_enable:'۳۰', group_id:'7', force_update:true }
  const {payload} = validateDraft(filled,data)
  expect(payload).toMatchObject({ name:'Starter', transfer_enable:30, group_id:7 })
  expect(payload).not.toHaveProperty('id')
  expect(payload).not.toHaveProperty('force_update')
  expect(validateDraft(filled,{...data, groupNames:new Map()}).errors?.group_id).toBeTruthy()
})

it('sends explicit constraints on opt-in, allowing intentional removal only', () => {
  const draft = {...makeDraft(plan), force_update:true, speed_limit:''}
  expect(validateDraft(draft,data,plan).payload).toMatchObject({
    force_update:1, device_limit:5, speed_limit:null, transfer_enable:80,
  })
  expect(makeDraft(plan).force_update).toBe(false)
})

it.each([['',null],['0',0],['۵٫۲۵',525],['٥.٢٥',525],['5.25',525],['9.345',935],
  ['1.005',Math.round(100*1.005)],['21474836.47',2147483647]] as const)(
  'matches the previous price conversion for %s', (value, expected) => {
    const draft = {...makeDraft(plan), reset_price:value}
    expect(validateDraft(draft,data,plan).payload?.reset_price).toBe(expected)
  })

it('rejects invalid numbers and out-of-range values before sending', () => {
  const draft = {...makeDraft(plan), device_limit:'-1', capacity_limit:'1.2', transfer_enable:'no',
    speed_limit:'2147483648', year_price:'Infinity', month_price:'1e2', quarter_price:'21474836.48',
    reset_traffic_method:'5'}
  const result = validateDraft(draft,data,plan)
  expect(result.payload).toBeUndefined()
  expect(Object.keys(result.errors ?? {})).toHaveLength(8)
})

it('refuses incomplete server rows instead of clearing an omitted limit', async () => {
  localStorage.setItem('authorization','test')
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
    data:[{id:1,name:'Half',sort:null,show:1,renew:0,count:1,transfer_enable:1,device_limit:null}],
  })))
  await expect(fetchRows(new AbortController().signal)).rejects.toThrow('Expected an integer')
})

it('does not expose raw technical errors', () => {
  expect(failure(500,'internal details')).toBe('请求失败')
  expect(failure(500,'该订阅下存在用户无法删除')).toBe('该订阅下存在用户无法删除')
})
