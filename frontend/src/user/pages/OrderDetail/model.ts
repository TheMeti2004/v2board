import { HttpError } from '../../../shared/http'
import { webUrl } from '../Dashboard/model'
import { orderTime } from '../Orders/time'
import { validTrade } from '../PlanDetail/order'

export function integer(value: unknown) {
  const parsed = typeof value === 'string' && /^-?\d+$/.test(value) ? Number(value) : value
  if (typeof parsed !== 'number' || !Number.isSafeInteger(parsed)) throw Error('Invalid order value')
  return parsed
}

export function readStatus(value: unknown) {
  const status = integer(value)
  if (status < 0 || status > 4) throw Error('Unknown order status')
  return status
}

export function readOrder(value: unknown, tradeNo: string) {
  const row = value as Record<string, unknown>
  if (!validTrade(tradeNo) || row?.trade_no !== tradeNo || typeof row.period !== 'string' || !row.period) {
    throw Error('Invalid order')
  }
  const plan = row.plan as Record<string, unknown> | null
  const planId = integer(row.plan_id ?? plan?.id)
  const deposit = planId === 0 && row.period === 'deposit'
  if (plan?.id != null && integer(plan.id) !== planId) throw Error('Mismatched plan')
  if (!deposit && (planId <= 0 || row.period === 'deposit' || typeof plan?.name !== 'string' || !plan.name.trim())) {
    throw Error('Invalid subscription')
  }
  // The server already subtracted wallet, coupon and unused subscription credit.
  // Reconstruct the original order price instead of using today's plan prices.
  const amount = Math.max(0, integer(row.total_amount))
  const balance = integer(row.balance_amount ?? 0)
  const discount = integer(row.discount_amount ?? 0)
  const surplus = integer(row.surplus_amount ?? 0)
  const refund = integer(row.refund_amount ?? 0)
  const bonus = integer(row.bounus ?? 0)
  return {
    tradeNo, status: readStatus(row.status), created: orderTime(integer(row.created_at)),
    deposit, period: row.period, name: typeof plan?.name === 'string' ? plan.name : '',
    transfer: plan?.transfer_enable == null ? null : integer(plan.transfer_enable),
    amount, balance, discount, surplus, refund, handling: integer(row.handling_amount ?? 0),
    paymentId: row.payment_id == null ? null : integer(row.payment_id),
    bonus, credit: integer(row.get_amount ?? amount + bonus),
    price: amount + balance + discount + surplus - refund,
  }
}

export function readMethods(value: unknown) {
  if (!Array.isArray(value)) throw Error('Invalid payment methods')
  const ids = new Set<number>()
  return value.map(method => {
    const id = integer(method?.id)
    const fixed = integer(method.handling_fee_fixed ?? 0)
    const percent = method.handling_fee_percent ?? 0
    if (id <= 0 || ids.has(id) || typeof method.name !== 'string' || !method.name.trim() ||
        typeof method.payment !== 'string' || !method.payment || fixed < 0 ||
        !/^\d+(\.\d{1,2})?$/.test(String(percent)) || Number(percent) > 100) {
      throw Error('Invalid payment method')
    }
    ids.add(id)
    return {
      id, name: method.name, icon: webUrl(method.icon), stripe: method.payment === 'StripeCredit',
      fixed, basisPoints: Math.round(Number(percent) * 100),
    }
  })
}
export type PaymentMethod = ReturnType<typeof readMethods>[number]

export function handlingFee(amount: number, method?: PaymentMethod) {
  // handling_fee_percent is decimal(5,2). Round once in minor units like OrderController.
  if (!method || amount <= 0) return 0
  return method.fixed + Math.round(amount * method.basisPoints / 10000)
}

export function checkoutUrl(value: unknown) {
  if (typeof value !== 'string' || !/^(https?:\/\/|\/(?!\/))[^\\\s]+$/i.test(value)) return
  const link = webUrl(value)
  if (!link) return
  const url = new URL(link)
  if (url.protocol === 'https:' || url.origin === location.origin) return url.href
}

// Only known refusals allow a fresh checkout. A network error or a malformed
// gateway response can occur after the charge was already submitted.
export function paymentRefused(error: unknown) {
  if (error instanceof HttpError && error.code) {
    return ['payment_unavailable', 'card_declined', 'conversion_timeout', 'validation_failed'].includes(error.code)
  }
  return error instanceof HttpError && ([400, 422, 429].includes(error.status) ||
    /^(payment method is not available|payment failed\. please check your credit card information|currency conversion has timed out|支付方式不可用|扣款失败，请检查信用卡信息|货币转换超时)/i.test(error.serverMessage))
}
