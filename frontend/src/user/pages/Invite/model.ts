import { HttpError } from '../../../shared/http'
import { getEnvelope } from '../../api'
import { t } from '../../i18n'
import { orderTime } from '../Orders/time'
import { formatPrice, readPriceConfig } from '../Plans/model'
import { label } from './messages'

function numeric(value: unknown) {
  const number = typeof value === 'string' && /^\d+(\.\d+)?$/.test(value) ? Number(value) : value
  if (typeof number !== 'number' || !Number.isFinite(number) || number < 0) throw Error('Invalid number')
  return number
}

export function commission(value: unknown) {
  if (typeof value === 'string' && /^\d+$/.test(value)) value = Number(value)
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null
}

function integer(value: unknown) {
  const number = commission(value)
  if (number === null) throw Error('Invalid integer')
  return number
}

export function readSettings(value: unknown) {
  const currency = readPriceConfig(value)
  const config = value as Record<string, unknown>
  const methods: unknown = config.withdraw_methods ?? []
  if (!Array.isArray(methods) || methods.some(method => typeof method !== 'string' || !method.trim())) {
    throw Error('Invalid withdrawal methods')
  }
  const distribution = Number(config.commission_distribution_enable) === 1
  return {
    ...currency, methods: methods as string[], closed: Number(config.withdraw_close ?? 0) !== 0,
    levels: distribution ? [1, 2, 3].map(level => numeric(config['commission_distribution_l' + level] ?? 0)) : null,
    limit: config.invite_gen_limit == null ? undefined : integer(config.invite_gen_limit),
  }
}

export function readInvites(value: unknown) {
  if (!value || typeof value !== 'object') throw Error('Invalid invitations')
  const { codes, stat } = value as Record<string, unknown>
  if (!Array.isArray(codes) || !Array.isArray(stat)) throw Error('Invalid invitations')
  return {
    codes: codes.map(row => {
      if (typeof row?.code !== 'string' || !row.code.trim()) throw Error('Invalid code')
      return { code: row.code as string, created: orderTime(integer(row.created_at), false) }
    }),
    registered: integer(stat[0]), earned: integer(stat[1]) / 100,
    // The distribution percentage can produce fractional minor units.
    pending: Number((numeric(stat[2]) / 100).toFixed(4)), rate: numeric(stat[3]),
  }
}

export async function readHistory(page: number, size: number, signal: AbortSignal) {
  const query = page === 1 && size === 10 ? '' : '?current=' + page + '&page_size=' + size
  const { data, total } = await getEnvelope<{ data: unknown, total: unknown }>('user/invite/details' + query, signal)
  if (!Array.isArray(data)) throw Error('Invalid commissions')
  return {
    total: integer(total),
    rows: data.map(row => ({
      created: orderTime(integer(row?.created_at), false), amount: formatPrice(integer(row.get_amount)),
    })),
  }
}

export function transferAmount(input: string) {
  const text = input.trim().replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) & 15)).replace(/[٫,]/, '.')
  if (!/^(?:\d+|\d*\.\d{1,2})$/.test(text)) return null
  const [whole = '', fraction = ''] = text.split('.')
  // Parse minor units directly so e.g. 0.29 never becomes 28.999... on the wire.
  const amount = Number(whole + fraction.padEnd(2, '0'))
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null
}

// These controller refusals also use HTTP 500. Treat other server failures as uncertain.
export function refusal(error: unknown, currency: string) {
  if (!(error instanceof HttpError)) return
  const message = error.serverMessage
  if (error.code === 'withdraw_disabled') return label('method')
  if (error.code === 'withdraw_minimum' && /^\d+(?:\.\d+)?$/.test(error.limit)) {
    return label('minimum') + ' ' + error.limit + ' ' + currency
  }
  if (/maximum number of creations|已达到创建数量上限/i.test(message)) return label('quota')
  if (/insufficient commission balance|推广佣金余额不足/i.test(message)) return label('insufficient')
  if (/unsupported withdrawal method|not_support_withdraw|不支持的提现方式/i.test(message)) return label('method')
  const minimum = /(?:minimum withdrawal commission is |最少提现佣金为：¥)(\d+(?:\.\d+)?)/i.exec(message)
  if (minimum) return label('minimum') + ' ' + minimum[1] + ' ' + currency
  if (error.status < 500 || /^(transfer failed|failed to open ticket|划转失败|工单创建失败)$/i.test(message)) return t('error')
}
