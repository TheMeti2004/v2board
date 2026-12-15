import { HttpError } from '../../../shared/http'
import { get, post } from '../../api'
import { t } from '../../i18n'
import { label } from './messages'

export const settings = {
  auto_renewal: '自动续费',
  remind_expire: '到期邮件提醒',
  remind_traffic: '流量邮件提醒',
}
export type Setting = keyof typeof settings
export type Mutation = Setting | 'deposit' | 'gift' | 'password' | 'reset' | 'unbind'

function enabled(value: unknown) {
  return value === true || value === 1 || value === '1'
}

function webLink(value: unknown) {
  if (typeof value !== 'string' || !/^https?:\/\/\S+$/i.test(value)) return null
  try {
    const url = new URL(value)
    if (!url.username && !url.password) return value
  } catch { /* Omit invalid links supplied by the site. */ }
  return null
}

export async function readAccount(signal: AbortSignal) {
  const info = await get<Record<string, unknown>>('user/info', signal)
  if (!info || typeof info.email !== 'string' || !info.email.trim()) throw Error('Invalid user')
  const id = info.telegram_id
  const amount = info.balance
  const balance = (typeof amount === 'number' || typeof amount === 'string' && amount.trim()) &&
    Number.isSafeInteger(Number(amount)) ? (Number(amount) / 100).toFixed(2) : '--.--'
  return {
    balance,
    telegramId: (typeof id === 'string' || typeof id === 'number') && /^\d+$/.test(String(id)) && Number(id) > 0
      ? String(id) : null,
    auto_renewal: enabled(info.auto_renewal),
    remind_expire: enabled(info.remind_expire),
    remind_traffic: enabled(info.remind_traffic),
  }
}

export async function readConfig(signal: AbortSignal) {
  const config = await get<Record<string, unknown>>('user/comm/config', signal)
  if (!config || (config.currency !== null && typeof config.currency !== 'string')) throw Error('Invalid configuration')
  return {
    currency: config.currency ?? '',
    telegram: enabled(config.is_telegram),
    discussion: webLink(config.telegram_discuss_link),
  }
}

export async function readBinding(signal: AbortSignal) {
  const [bot, subscription] = await Promise.all([
    get<{ username: unknown }>('user/telegram/getBotInfo', signal),
    get<{ subscribe_url: unknown }>('user/getSubscribe', signal),
  ])
  const url = webLink(subscription?.subscribe_url)
  if (!url || typeof bot?.username !== 'string' || !/^[a-zA-Z0-9_]+$/.test(bot.username)) {
    throw Error('Invalid binding details')
  }
  return { username: bot.username, command: '/bind ' + url }
}

export function depositAmount(value: string) {
  const normalized = value.trim().replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660)).replace(/[٫,]/, '.')
  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(normalized)) return null
  const [whole, fraction = ''] = normalized.split('.')
  // OrderController compares integer minor units with an exclusive upper limit.
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return amount > 0 && amount < 9999999 ? amount : null
}

// Persist only the unresolved state. Never replay a save after a timeout or reload.
const pendingDeposit = 'v2board:profile:pending-deposit'

export async function checkDeposit(signal: AbortSignal) {
  if (sessionStorage.getItem(pendingDeposit) !== '1') return false
  try {
    const orders = await get<{ status: number }[]>('user/order/fetch', signal)
    if (!Array.isArray(orders) || orders.some(order => ![2, 3, 4].includes(Number(order?.status)))) return true
    if (!signal.aborted) sessionStorage.removeItem(pendingDeposit)
    return false
  } catch {
    return true
  }
}

export async function createDeposit(amount: number, signal: AbortSignal) {
  sessionStorage.setItem(pendingDeposit, '1')
  const trade = await post<unknown>('user/order/save', {
    plan_id: 0, period: 'deposit', deposit_amount: amount,
  }, signal)
  if (typeof trade !== 'string' || !/^[\w-]+$/.test(trade)) throw Error('Invalid trade number')
  sessionStorage.removeItem(pendingDeposit)
  return trade
}

export function actionError(action: Mutation, error: unknown) {
  if (error instanceof HttpError) {
    const message = error.serverMessage
    if (action === 'gift' && /gift card/i.test(message)) {
      return label(/already been used|usage limit/i.test(message) ? 'used' : 'invalid')
    }
    if (action === 'password' && /old password is wrong|旧密码有误/i.test(message)) return label('incorrect')
    if (action === 'deposit' && /unpaid or pending order|未付款或开通中的订单/i.test(message)) return t('还有没支付的订单')
    if (error.status < 500) return t('error')
  }
  return t('unknown')
}
