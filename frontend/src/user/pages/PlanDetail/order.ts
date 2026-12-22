import { HttpError } from '../../../shared/http'
import type { BillingPeriod } from '../Plans/model'

function integer(value: unknown) {
  const number = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  if (typeof number !== 'number' || !Number.isSafeInteger(number) || number < 0) throw Error('Invalid value')
  return number
}

export function readCoupon(value: unknown, code: string) {
  if (!value || typeof value !== 'object') throw Error('Invalid coupon')
  const row = value as Record<string, unknown>
  const type = integer(row.type)
  if ((type !== 1 && type !== 2) || typeof row.name !== 'string' || !row.name.trim() ||
      (row.limit_period != null && !Array.isArray(row.limit_period))) throw Error('Invalid coupon')
  return {
    code, name: row.name, type, value: integer(row.value),
    id: row.id == null ? null : integer(row.id), periods: row.limit_period,
  }
}
export type Coupon = ReturnType<typeof readCoupon>

function positive(value: unknown) {
  const n = Number(value)
  return Number.isSafeInteger(n) && n > 0 ? n : 0
}

export function estimate(price: number, coupon: Coupon | undefined,
  account: { discount?: number | null, balance?: number }, orders: Orders = []) {
  // Match setVipDiscount: both percentages use the original price, rounded once in minor units.
  const member = Math.min(100, positive(account.discount))
  const percent = Math.min(100, member + (coupon?.type === 2 ? coupon.value : 0))
  const fixed = coupon?.type === 1 ? coupon.value : 0
  const discount = Math.min(price, fixed + Math.round(price * percent / 100))
  // Only a single pending order can be replaced. Cancellation returns its held balance first.
  const active = orders.filter(order => order.status < 2)
  const refund = active.length === 1 && active[0]?.status === 0 ? active[0].held : 0
  const wallet = Math.min(price - discount, positive(account.balance) + refund)
  return { member, discount, wallet, refund, due: price - discount - wallet }
}

export function validTrade(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(value) &&
    !/^(null|undefined|true|false|error|success|0)$/i.test(value)
}

export function readOrders(value: unknown) {
  if (!Array.isArray(value)) throw Error('Invalid orders')
  return value.map(row => {
    if (!validTrade(row?.trade_no)) throw Error('Invalid trade number')
    const status = integer(row.status)
    if (status > 4 || typeof row.period !== 'string') throw Error('Invalid order')
    return {
      trade: row.trade_no as string, status, planId: integer(row.plan_id), period: row.period as string,
      held: positive(row.balance_amount),
      couponId: row.coupon_id == null ? 0 : integer(row.coupon_id),
    }
  })
}
type Orders = ReturnType<typeof readOrders>

// Persist a comparison with the last server read, never the coupon code or a request to replay.
const storageKey = 'v2board:plan:pending-order'
type Attempt = { planId: number, period: BillingPeriod, couponId: number | null, existing: string[] }

export function markAttempt(orders: Orders, planId: number, period: BillingPeriod, coupon?: Coupon) {
  const existing = orders.filter(order => order.planId === planId && order.period === period).map(order => order.trade)
  const attempt: Attempt = { planId, period, couponId: coupon ? coupon.id : 0, existing }
  sessionStorage.setItem(storageKey, JSON.stringify(attempt))
  return attempt
}

export function readAttempt(): Attempt | null {
  const raw = sessionStorage.getItem(storageKey)
  if (!raw) return null
  try {
    const value = JSON.parse(raw)
    if (Array.isArray(value?.existing) && value.existing.every(validTrade)) return value
  } catch { /* Nothing to match against. */ }
  return null
}

export function clearAttempt() {
  sessionStorage.removeItem(storageKey)
}

export function recoverTrade(orders: Orders, attempt: Attempt) {
  const matches = orders.filter(order => order.planId === attempt.planId && order.period === attempt.period &&
    order.couponId === attempt.couponId && !attempt.existing.includes(order.trade))
  if (matches.length === 1) return matches[0]!.trade
}

// Laravel also returns HTTP 500 for these explicit, pre-commit refusals.
export function rejection(error: unknown) {
  if (!(error instanceof HttpError)) return
  const reason = error.serverMessage
  if (error.code === 'plan_change_disabled') return 'unavailable'
  if (/unpaid or pending order|未付款或开通中的订单/i.test(reason)) return 'pending'
  if (/coupon|优惠券|优惠码/i.test(reason)) return 'coupon'
  if (/sold out|已售罄/i.test(reason)) return 'sold'
  if (/subscription plan does not exist|this subscription (cannot be renewed|has expired)|payment period cannot be purchased|订阅计划不存在|该订阅无法续费|订阅已过期|订阅周期无法进行购买|不允许更改订阅/i.test(reason)) return 'unavailable'
  if ([400, 409, 422, 429].includes(error.status) || /^(failed to create order|insufficient balance|余额不足|订单创建失败)$/i.test(reason)) return 'error'
}
