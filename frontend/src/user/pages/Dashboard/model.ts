import { dateText } from '../../format'

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid record')
  return value as Record<string, unknown>
}

function count(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw Error('Invalid count')
  return value
}

function enabled(value: unknown) {
  return value === 1 || value === true || value === '1'
}

export function webUrl(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) return
  try {
    const url = new URL(value, location.href)
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href
  } catch {
    return
  }
}

export function readStats(value: unknown) {
  if (!Array.isArray(value)) throw Error('Invalid statistics')
  return { orders: count(value[0]), tickets: count(value[1]) }
}

export function readCurrency(value: unknown) {
  const { currency_symbol } = record(value)
  if (currency_symbol === null) return ''
  if (typeof currency_symbol !== 'string') throw Error('Invalid currency')
  return currency_symbol
}

export function readNotices(value: unknown) {
  if (!Array.isArray(value)) throw Error('Invalid notices')
  return value.map(item => {
    const { id, title, created_at, tags, content, img_url } = record(item)
    if (typeof title !== 'string') throw Error('Invalid title')
    return {
      id: count(id), title, date: dateText(count(created_at), '-'), image: webUrl(img_url),
      popup: Array.isArray(tags) && tags.includes('弹窗'),
      content: typeof content === 'string' ? content : '',
    }
  })
}

export function readSubscription(value: unknown) {
  const user = record(value)
  const url = typeof user.subscribe_url === 'string' && /^https?:\/\//i.test(user.subscribe_url)
    ? webUrl(user.subscribe_url) : undefined
  if (user.plan_id === null || user.plan_id === 0) return { url, plan: null }
  const id = count(user.plan_id)
  const plan = record(user.plan)
  if (typeof plan.name !== 'string' || (plan.id != null && plan.id !== id)) throw Error('Invalid plan')
  const used = count(user.u) + count(user.d)
  const total = count(user.transfer_enable)
  const percentage = total > 0 ? used / total * 100 : 0
  const expires = user.expired_at === null ? null : count(user.expired_at)
  return {
    url, plan: {
      id, name: plan.name, used, total, percentage, rate: Math.round(percentage * 100) / 100, expires,
      date: expires == null ? '' : dateText(expires, '/', 'full'),
      renew: enabled(plan.renew), listed: enabled(plan.show),
      resetDay: user.reset_day == null ? null : count(user.reset_day),
      resetPrice: plan.reset_price == null ? 0 : count(plan.reset_price),
      allowNewPeriod: enabled(user.allow_new_period),
      online: count(user.alive_ip ?? 0), limit: user.device_limit == null ? '∞' : count(user.device_limit),
    },
  }
}
