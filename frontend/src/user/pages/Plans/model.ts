// Display and selection order match the subscription form. Data resets are separate orders.
export const periodLabels = {
  month_price: '月付',
  quarter_price: '季付',
  half_year_price: '半年付',
  year_price: '年付',
  two_year_price: '两年付',
  three_year_price: '三年付',
  onetime_price: '一次性',
} as const
export type BillingPeriod = keyof typeof periodLabels
export type Plan = ReturnType<typeof readPlan>

export function formatPrice(minor: number) {
  return (minor / 100).toFixed(2)
}

export function readPriceConfig(value: unknown) {
  if (!value || typeof value !== 'object') throw Error('Invalid price config')
  const { currency, currency_symbol: symbol } = value as Record<string, unknown>
  if ((symbol != null && typeof symbol !== 'string') || (currency != null && typeof currency !== 'string')) {
    throw Error('Invalid currency')
  }
  return { symbol: symbol?.trim() ?? '', currency: currency?.trim() ?? '' }
}

export function formatMoney(minor: number, config: ReturnType<typeof readPriceConfig>) {
  const { symbol, currency } = config
  return [symbol !== currency && symbol, formatPrice(minor), currency].filter(Boolean).join(' ')
}

function integer(value: unknown) {
  const number = typeof value === 'string' && /^-?\d+$/.test(value) ? Number(value) : value
  if (typeof number !== 'number' || !Number.isSafeInteger(number)) throw Error('Invalid plan value')
  return number
}

function enabled(value: unknown) {
  return value === 1 || value === '1' || value === true
}

export function readPlan(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid plan')
  const row = value as Record<string, unknown>
  const id = integer(row.id)
  if (id <= 0 || typeof row.name !== 'string' || !row.name.trim()) throw Error('Invalid plan')
  const periods = (Object.keys(periodLabels) as BillingPeriod[]).flatMap(key => {
    if (row[key] == null) return []
    const price = integer(row[key])
    if (price < 0) throw Error('Invalid price')
    return [{ key, price }]
  })
  return {
    id, name: row.name, listed: enabled(row.show), renew: enabled(row.renew), periods,
    content: typeof row.content === 'string' ? row.content : '',
  }
}

export function readPlans(value: unknown) {
  if (!Array.isArray(value)) throw Error('Invalid plan list')
  return value.flatMap(item => {
    const plan = readPlan(item)
    if (!plan.listed) return []
    // Only the list endpoint subtracts active subscribers from capacity.
    const remaining = item.capacity_limit === null ? null : integer(item.capacity_limit)
    return [{ ...plan, remaining }]
  })
}
