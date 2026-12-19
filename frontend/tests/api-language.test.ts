import { readFileSync, readdirSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import errorKeys from '../../resources/panel-errors.json'
import { HttpError, send } from '../src/shared/http'
import { paymentRefused } from '../src/user/pages/OrderDetail/model'
import { rejection } from '../src/user/pages/PlanDetail/order'
import { refusal } from '../src/user/pages/Invite/model'
import { label, policyError } from '../src/user/pages/Tickets/messages'

const locales = ['en-US', 'fa-IR', 'zh-CN', 'ru-RU']
const source = (path: string) => readFileSync('../' + path, 'utf8')
const catalog = (locale: string) => JSON.parse(source('resources/lang/' + locale + '.json')) as Record<string, string>
const base = catalog('en-US')
const placeholders = (text: string) => [...text.matchAll(/:[a-zA-Z_]\w*/g)].map(m => m[0]).sort()

it.each(locales)('covers every JSON key and keeps placeholders in %s', locale => {
  const translations = catalog(locale)
  expect(Object.keys(translations).sort()).toEqual(Object.keys(base).sort())
  const raw = source('resources/lang/' + locale + '.json')
  expect(raw.split('\n').filter(line => line.trim().startsWith('"'))).toHaveLength(Object.keys(base).length)
  for (const [id, value] of Object.entries(translations)) {
    expect(value.trim(), id).not.toBe('')
    expect(placeholders(value), id).toEqual(placeholders(id))
    if (locale !== 'zh-CN') expect(value, id).not.toMatch(/\p{Script=Han}/u)
  }
  const validation = source('resources/lang/' + locale + '/validation.php')
  const shape = (php: string) => [...php.matchAll(/'(\w+)' => (.*)/g)].map(m => [m[1], placeholders(m[2]!)])
  expect(shape(validation)).toEqual(shape(source('resources/lang/en-US/validation.php')))
})

it('registers each literal PHP message and each emitted domain error', () => {
  const paths = readdirSync('../app', { recursive: true, encoding: 'utf8' })
  const keys = new Set(Object.values(errorKeys))
  for (const path of paths.filter(p => p.endsWith('.php'))) {
    const php = source('app/' + path)
    for (const match of php.matchAll(/__\(\s*(['"])(.+?)\1\s*[,)]/g)) keys.add(match[2]!)
    for (const match of php.matchAll(/new PanelError\('([^']+)'/g)) expect(Object.hasOwn(errorKeys, match[1]!), path).toBe(true)
  }
  for (const key of keys) expect(Object.hasOwn(base, key), key).toBe(true)
})

it.each(locales)('distinguishes refused payments from unknown and pending results in %s', locale => {
  const translated = catalog(locale)
  const failure = (code: keyof typeof errorKeys) => new HttpError(500, translated[errorKeys[code]], code)
  for (const code of ['payment_unavailable', 'card_declined', 'conversion_timeout'] as const) {
    expect(paymentRefused(failure(code))).toBe(true)
  }
  for (const code of ['gateway_failed', 'payment_unknown', 'order_pending'] as const) {
    expect(paymentRefused(failure(code))).toBe(false)
  }
  expect(paymentRefused(new HttpError(422, 'Payment method is not available', 'payment_unknown'))).toBe(false)
  expect(rejection(failure('order_pending'))).toBe('pending')
  expect(rejection(failure('coupon_expired'))).toBe('coupon')
  expect(rejection(failure('plan_change_disabled'))).toBe('unavailable')
  expect(rejection(failure('sold_out'))).toBe('sold')
  expect(policyError(failure('ticket_paid'))).toBe(label('paid'))
  expect(policyError(failure('ticket_disabled'))).toBe(label('disabled'))
  expect(failure('admin_ticket_missing').serverMessage).toBe('工单不存在')
})

it('keeps older responses working and reads a numeric limit independently of the translation', async () => {
  expect(paymentRefused(new HttpError(500, 'Payment method is not available'))).toBe(true)
  expect(paymentRefused(new HttpError(500, 'Payment gateway request failed'))).toBe(false)
  expect(paymentRefused(new HttpError(500, '支付方式不可用'))).toBe(true)
  expect(rejection(new HttpError(500, 'You have an unpaid or pending order'))).toBe('pending')
  expect(policyError(new HttpError(500, '请先购买套餐'))).toBe(label('paid'))
  const response = Response.json({ message: 'Минимальная сумма вывода комиссии составляет 12.5.' }, {
    status: 500, headers: { 'X-V2Board-Error': 'withdraw_minimum', 'X-V2Board-Limit': '12.5' },
  })
  const fetch = vi.fn().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetch)
  try {
    const failure = await send('user/ticket/withdraw', undefined, {}, 'session', 'ru-RU').catch(err => err)
    expect(failure).toBeInstanceOf(HttpError)
    expect(refusal(failure, 'EUR')).toContain('12.5 EUR')
    expect(fetch).toHaveBeenCalledExactlyOnceWith(expect.any(URL), expect.objectContaining({
      headers: expect.objectContaining({ 'Content-Language': 'ru-RU', 'X-V2Board-Panel': 'user' }),
    }))
  } finally { vi.unstubAllGlobals() }
})
