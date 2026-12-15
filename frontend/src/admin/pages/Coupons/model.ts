import { tr } from '../../api'
import { localDate } from '../Users/Filters'

function integer(raw: unknown) {
    const value = typeof raw === 'string' && /^-?\d+$/.test(raw) ? Number(raw) : raw
    if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new TypeError('Invalid coupon number')
    return value
}

function choices(raw: unknown) {
    if (raw === null) return []
    if (!Array.isArray(raw) || raw.some(item => typeof item !== 'string' && !Number.isSafeInteger(item))) {
        throw new TypeError('Invalid coupon restrictions')
    }
    return raw.map(String)
}

export function readCoupon(input: unknown) {
    if (!input || typeof input !== 'object') throw new TypeError('Invalid coupon')
    const row = input as Record<string, unknown>
    const type = integer(row.type)
    const show = typeof row.show === 'boolean' ? Number(row.show) : integer(row.show)
    if (typeof row.name !== 'string' || typeof row.code !== 'string' ||
        ![1, 2].includes(type) || ![0, 1].includes(show)) throw new TypeError('Invalid coupon fields')
    return {
        id: integer(row.id), name: row.name, code: row.code, show: show === 1,
        type, value: integer(row.value),
        started_at: integer(row.started_at), ended_at: integer(row.ended_at),
        limit_use: row.limit_use === null ? null : integer(row.limit_use),
        limit_use_with_user: row.limit_use_with_user === null ? null : integer(row.limit_use_with_user),
        limit_plan_ids: choices(row.limit_plan_ids), limit_period: choices(row.limit_period),
    }
}

export type Coupon = ReturnType<typeof readCoupon>

export function makeDraft(row?: Coupon) {
    return {
        name: row?.name ?? '', code: row?.code ?? '', type: row?.type ?? 1,
        value: row ? String(row.type === 1 ? row.value / 100 : row.value) : '',
        started_at: row ? localDate(row.started_at) : '',
        ended_at: row ? localDate(row.ended_at) : '',
        limit_use: String(row?.limit_use ?? ''),
        limit_use_with_user: String(row?.limit_use_with_user ?? ''),
        limit_plan_ids: row?.limit_plan_ids ?? [], limit_period: row?.limit_period ?? [],
        generate_count: '',
    }
}

export type Draft = ReturnType<typeof makeDraft>
export type Payload = Omit<Coupon, 'id' | 'code' | 'show' | 'limit_plan_ids' | 'limit_period'> & {
    id?: number
    code?: string
    generate_count?: number
    limit_plan_ids: string[] | null
    limit_period: string[] | null
}

function normalize(input: string) {
    return input.trim().replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) & 15)).replace('٫', '.')
}

// v2_coupon stores times, quotas and amounts as signed INTs, restrictions as VARCHAR(255).
const maxInt = 2147483647

export function validate(draft: Draft, id?: number) {
    const { t } = window.adminI18n
    const errors: Partial<Record<keyof Draft, string>> = {}
    const name = draft.name.trim()
    const code = draft.code.trim()
    const type = draft.type
    const raw = normalize(draft.value)
    const value = type === 1 ? Math.round(Number(raw) * 100) : Number(raw)
    const started_at = Date.parse(draft.started_at) / 1000
    const ended_at = Date.parse(draft.ended_at) / 1000
    const count = normalize(draft.generate_count)
    const { limit_plan_ids, limit_period } = draft

    if (!name) errors.name = t('名称不能为空')
    if (id && !code) errors.code = tr('Enter a coupon code.', 'کد تخفیف را وارد کنید.', '请输入优惠券码。')
    if (!raw) errors.value = t('金额或比例不能为空')
    else if (type === 1 && (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(raw) || value <= 0 || value > maxInt)) {
        errors.value = t('金额或比例格式有误')
    } else if (type === 2 && (!/^\d+$/.test(raw) || value < 1 || value > 100)) {
        errors.value = tr('Enter a whole percentage from 1 to 100.', 'درصد را با عدد صحیح بین ۱ تا ۱۰۰ وارد کنید.', '请输入 1 到 100 之间的整数。')
    }
    if (!draft.started_at) errors.started_at = t('开始时间不能为空')
    else if (!Number.isInteger(started_at) || started_at < 0 || started_at > maxInt) errors.started_at = t('开始时间格式有误')
    if (!draft.ended_at) errors.ended_at = t('结束时间不能为空')
    else if (!Number.isInteger(ended_at) || ended_at > maxInt) errors.ended_at = t('结束时间格式有误')
    else if (ended_at <= started_at) {
        errors.ended_at = tr('End time must follow the start.', 'زمان پایان باید بعد از شروع باشد.', '结束时间必须晚于开始时间。')
    }
    function quota(key: 'limit_use' | 'limit_use_with_user') {
        const input = normalize(draft[key])
        if (!input) return null
        if (!/^\d+$/.test(input) || Number(input) > maxInt) {
            errors[key] = t(key === 'limit_use' ? '最大使用次数格式有误' : '限制用户使用次数格式有误')
        }
        return Number(input)
    }
    const limit_use = quota('limit_use')
    const limit_use_with_user = quota('limit_use_with_user')
    if (JSON.stringify(limit_plan_ids).length > 255) errors.limit_plan_ids = t('指定订阅格式有误')
    if (JSON.stringify(limit_period).length > 255) errors.limit_period = t('指定周期格式有误')
    if (count && (!/^\d+$/.test(count) || Number(count) < 1)) {
        errors.generate_count = tr('Enter a positive quantity.', 'تعداد باید عدد صحیح مثبت باشد.', '请输入正整数。')
    } else if (Number(count) > 500) errors.generate_count = t('生成数量最大为500个')

    const payload: Payload = {
        name, type, value, started_at, ended_at, limit_use, limit_use_with_user,
        limit_plan_ids: limit_plan_ids.length ? limit_plan_ids : null,
        limit_period: limit_period.length ? limit_period : null,
        ...(id && { id }), ...(code && { code }),
        ...(!id && !code && count && { generate_count: Number(count) }),
    }
    return { errors, payload: Object.keys(errors).length ? null : payload }
}
