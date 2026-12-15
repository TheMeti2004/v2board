import { tr } from '../../api'
import { amount } from '../Orders/model'
import { message } from '../Plans/messages'
import { localDate } from '../Users/Filters'

export const cardTypes = {
    1: { name: '金额', action: '增加账户余额' },
    2: { name: '时长', action: '增加订阅时长' },
    3: { name: '流量', action: '增加套餐流量' },
    4: { name: '重置', action: '重置套餐流量' },
    5: { name: '套餐', action: '兑换订阅套餐' },
}
type CardType = keyof typeof cardTypes

export interface GiftCard {
    id: number
    name: string
    code: string
    type: CardType
    value: number | null
    plan_id: number | null
    limit_use: number | null
    started_at: number
    ended_at: number
}

export type GiftCardFields = Omit<GiftCard, 'id' | 'code'> & { id?: number, code?: string, generate_count?: number }

export function readCard(row: GiftCard): GiftCard {
    function integer(input: unknown) {
        const n = typeof input === 'string' && /^-?\d+$/.test(input) ? Number(input) : input
        if (typeof n !== 'number' || !Number.isSafeInteger(n)) throw new TypeError()
        return n
    }
    if (typeof row.name !== 'string' || typeof row.code !== 'string' || !Object.hasOwn(cardTypes, row.type)) {
        throw new TypeError()
    }
    return {
        name: row.name, code: row.code, id: integer(row.id), type: integer(row.type) as CardType,
        value: row.value == null ? null : integer(row.value),
        plan_id: row.plan_id == null ? null : integer(row.plan_id),
        limit_use: row.limit_use === null ? null : integer(row.limit_use),
        started_at: integer(row.started_at), ended_at: integer(row.ended_at),
    }
}

export function unit(type: CardType, currency: string) {
    return type === 1 ? currency : type === 3 ? 'GB' : type === 4 ? '' : window.adminI18n.t('天')
}

export function displayValue({ type, value }: GiftCard, currency: string) {
    if (type === 4 || value === null) return '-'
    if (type === 5 && value === 0) return window.adminI18n.t('永久有效')
    return (type === 1 ? amount(value) : value) + ' ' + unit(type, currency)
}

export function makeDraft(row?: GiftCard) {
    return {
        name: row?.name ?? '', code: row?.code ?? '', type: row?.type ?? 1,
        value: row?.value == null || row.type === 4 ? '' : String(row.type === 1 ? row.value / 100 : row.value),
        plan_id: String(row?.plan_id ?? ''), limit_use: String(row?.limit_use ?? ''), generate_count: '',
        started_at: row ? localDate(row.started_at) : '', ended_at: row ? localDate(row.ended_at) : '',
    }
}

type Draft = ReturnType<typeof makeDraft>
export type Field = keyof Draft
const maxInt = 2147483647 // Signed INT in v2_giftcard.

function normalize(input: string) {
    return input.trim().replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) & 15)).replace('٫', '.')
}

export function validate(draft: Draft, plans: Map<number, string>, id?: number) {
    const { t } = window.adminI18n
    const errors: Partial<Record<Field, string>> = {}
    const { type } = draft
    const name = draft.name.trim()
    const code = draft.code.trim()
    const raw = normalize(draft.value)
    const value = type === 4 ? 0 : type === 1 ? Math.round(Number(raw) * 100) : Number(raw)
    const plan_id = type === 5 ? Number(draft.plan_id) : null
    const started_at = Date.parse(draft.started_at) / 1000
    const ended_at = Date.parse(draft.ended_at) / 1000
    const limit = normalize(draft.limit_use)
    const count = normalize(draft.generate_count)
    if (!name) errors.name = t('名称不能为空')
    if (id && !code) errors.code = tr('Enter a redemption code.', 'کد کارت را وارد کنید.', '请输入礼品卡卡密。')
    if (type !== 4) {
        if (!raw) errors.value = t('数值不能为空')
        else if (type === 1) {
            if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(raw) || value > maxInt) errors.value = t('数值格式有误')
        } else if (!/^\d+$/.test(raw) || value > maxInt) errors.value = message('invalidNumber')
    }
    if (plan_id !== null && !plans.has(plan_id)) errors.plan_id = t('订阅不能为空')
    if (!draft.started_at) errors.started_at = t('开始时间不能为空')
    else if (!Number.isInteger(started_at) || started_at < 0 || started_at > maxInt) errors.started_at = t('开始时间格式有误')
    if (!draft.ended_at) errors.ended_at = t('结束时间不能为空')
    else if (!Number.isInteger(ended_at) || ended_at > maxInt) errors.ended_at = t('结束时间格式有误')
    else if (ended_at <= started_at) errors.ended_at = tr('End time must follow start time.',
        'زمان پایان باید بعد از زمان شروع باشد.', '结束时间必须晚于开始时间。')
    if (limit && (!/^\d+$/.test(limit) || Number(limit) > maxInt)) errors.limit_use = t('最大使用次数格式有误')
    if (count && (!/^\d+$/.test(count) || Number(count) < 1)) errors.generate_count = tr(
        'Enter a whole number from 1 to 500.', 'عددی صحیح بین ۱ تا ۵۰۰ وارد کنید.', '请输入 1 到 500 之间的整数。')
    else if (Number(count) > 500) errors.generate_count = t('生成数量最大为500个')

    const fields: GiftCardFields = {
        id, name, type, value, plan_id, started_at, ended_at, limit_use: limit ? Number(limit) : null,
        ...(code ? { code } : count && !id ? { generate_count: Number(count) } : {}),
    }
    return { fields, errors }
}
