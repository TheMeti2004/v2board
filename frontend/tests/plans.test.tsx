import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { Plans } from '../src/admin/pages/Plans'
import { fetchPlans } from '../src/admin/pages/Plans/planApi'
import { currency } from '../src/admin/pages/Dashboard/data'

beforeEach(() => {
  vi.stubGlobal('adminI18n', { locale: 'en-US', t: (key: string) => key, rtl: false })
  vi.stubGlobal('settings', { secure_path: 'sample' })
  localStorage.setItem('authorization', 'test-session')
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('preserves names, zero and blank fields and the group ID when parsing fails to find its label', async () => {
  const plan = {
    id: '1', name: 'نام نمونه', group_id: 3, sort: null, count: '0',
    transfer_enable: 30, device_limit: null, speed_limit: null, capacity_limit: null,
    reset_traffic_method: null, show: '0', renew: 1, month_price: '525',
    quarter_price: 0, half_year_price: null, year_price: null, two_year_price: null,
    three_year_price: null, onetime_price: null, reset_price: null,
  }
  const send = vi.fn()
    .mockResolvedValueOnce(Response.json({data: {email: 'sample@example.test'}}))
    .mockResolvedValueOnce(Response.json({data: [plan]}))
    .mockResolvedValueOnce(Response.json({data: []}))
    .mockResolvedValueOnce(Response.json({data: {site:{currency:'USD',currency_symbol:'$'}}}))
  vi.stubGlobal('fetch', send)
  const data = await fetchPlans(new AbortController().signal)
  expect(send).toHaveBeenCalledTimes(4)
  render(<Plans state={{status: 'ready', data}} />)
  const cells = within(screen.getByRole('table')).getAllByRole('cell')
  expect(cells).toHaveLength(17)
  expect(cells.slice(3, 16).map(cell => cell.textContent?.trim())).toEqual([
    plan.name, '0', '30 GB', '-', '5.25', '0.00',
    '-', '-', '-', '-', '-', '-', '3',
  ])
})

it('keeps the dashboard unit consistent when a site clears its currency code', async () => {
  const send = vi.fn()
    .mockResolvedValueOnce(Response.json({data:{site:{currency:null, currency_symbol:'€'}}}))
    .mockResolvedValueOnce(Response.json({data:{site:{currency:null, currency_symbol:null}}}))
    .mockResolvedValueOnce(Response.json({data:{site:{currency:[], currency_symbol:'€'}}}))
  vi.stubGlobal('fetch', send)
  const read = () => currency(new AbortController().signal)
  await expect(read()).resolves.toBe('€')
  await expect(read()).resolves.toBe('')
  await expect(read()).rejects.toThrow()
})

it('distinguishes loading, error, and an empty result', () => {
  const { rerender } = render(<Plans state={{status: 'loading'}} />)
  expect(screen.getByRole('status').textContent).toBe('正在加载')
  rerender(<Plans state={{status: 'error'}} />)
  expect(screen.getByRole('alert').textContent).toContain('Try again')
  rerender(<Plans state={{status: 'ready', data: {plans: [], groupNames:new Map(), email:'', currency:'USD', symbol:'$'}}} />)
  expect(screen.getByRole('status').textContent).toBe('暂无数据')
  expect(screen.queryByRole('alert')).toBeNull()
})
