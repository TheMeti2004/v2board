import { clock } from '../../../shared/time'
import { HttpError } from '../../../shared/http'
import { message } from '../Plans/messages'
import { priceColumns } from '../Plans/planApi'
import type { Field } from '../Users/Filters'

export interface Order {
    id: number
    trade_no: string
    type: number
    user_id: number
    invite_user_id?: number | null
    plan_name?: string
    period: string
    status: number
    total_amount: number
    commission_balance: number
    commission_status: number
    created_at: number
}

export const periods = { ...priceColumns, reset_price: '流量重置包' }
export const statuses = ['待支付', '开通中', '已取消', '已完成', '已折抵']
export const commissions = ['待确认', '发放中', '已发放', '已驳回']
export const orderHint = '标记为[已支付]后将会由系统进行开通后并完成'
export const commissionHint = '标记为[有效]后将会由系统处理后发放到用户并完成'

export function cycle(key: string) {
    return Object.hasOwn(periods, key) ? window.adminI18n.t(periods[key as keyof typeof periods]) : '-'
}

export function amount(value: number | null, unit = '') {
    if (value === undefined || !Number.isFinite(Number(value))) return '-'
    return (Number(value) / 100).toFixed(2) + (unit ? ' ' + unit : '')
}

export function timestamp(seconds: number, detail = false) {
    return clock.format(seconds, detail ? 'full' : 'minute') || browserTimestamp(seconds, detail)
}

export function browserTimestamp(seconds: number, detail = true) {
    const date = new Date(seconds * 1000)
    if (!Number.isFinite(date.getTime())) return '-'
    const pad = (n: number) => String(n).padStart(2, '0')
    const day = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join(detail ? '-' : '/')
    const time = [pad(date.getHours()), pad(date.getMinutes())]
    if (detail) time.push(pad(date.getSeconds()))
    return day + ' ' + time.join(':')
}

export function orderFields(): Field[] {
    const { t } = window.adminI18n
    const options = (keys: string[]) => keys.map((key, index) => ({ value: String(index), label: t(key) }))
    return [
        { key: 'trade_no', title: t('订单号'), conditions: ['模糊', '='] },
        { key: 'status', title: t('订单状态'), conditions: ['='], options: options(['未支付', '已支付', '已取消', '已完成', '已折抵']) },
        { key: 'commission_status', title: t('佣金状态'), conditions: ['='], options: options(['待确认', '发放中', '已发放', '无效']) },
        { key: 'user_id', title: t('用户ID'), conditions: ['='] },
        { key: 'invite_user_id', title: t('邀请人ID'), conditions: ['=', '!='] },
        { key: 'callback_no', title: t('回调单号'), conditions: ['模糊'] },
        { key: 'commission_balance', title: t('佣金金额'), conditions: ['>', '<', '=', '!=', '>=', '<='] },
    ]
}

const knownErrors = new Set([
    '订单不存在', '只能对待支付的订单进行操作', '更新失败', '该用户不存在', '该订阅不存在',
    '该用户还有待支付的订单，无法分配', '订单创建失败', '订阅不能为空', '邮箱不能为空',
    '支付金额不能为空', '订阅周期不能为空', '订阅周期格式有误', '佣金状态格式不正确',
])

export function orderError(error: unknown) {
    if (error instanceof HttpError) {
        if (knownErrors.has(error.serverMessage)) return window.adminI18n.t(error.serverMessage)
        if (error.status === 422) return message('invalid')
    }
    return message('unknown')
}
