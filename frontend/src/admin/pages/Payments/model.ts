import { tr } from '../../api'
import { message } from '../Plans/messages'

// Keep configuration and any extra provider data out of the list state.
export function readPayment(raw: unknown) {
    if (!raw || typeof raw !== 'object') throw new TypeError()
    const row = raw as Record<string, unknown>
    const { name, payment, icon, notify_domain, notify_url, handling_fee_fixed, handling_fee_percent } = row
    const id = Number(row.id)
    if (!Number.isSafeInteger(id) || id < 1 || typeof name !== 'string' || typeof payment !== 'string' ||
        typeof notify_url !== 'string' || ![0, 1, '0', '1', false, true].includes(row.enable as number) ||
        (icon != null && typeof icon !== 'string') || (notify_domain != null && typeof notify_domain !== 'string') ||
        (handling_fee_fixed != null && !Number.isSafeInteger(Number(handling_fee_fixed))) ||
        (handling_fee_percent != null && !Number.isFinite(Number(handling_fee_percent)))) throw new TypeError()
    return {
        id, name, payment, notify_url, enable: Number(row.enable) === 1,
        icon: icon ?? '', notify_domain: notify_domain ?? '',
        handling_fee_fixed: handling_fee_fixed == null ? '' : String(Number(handling_fee_fixed) / 100),
        handling_fee_percent: String(handling_fee_percent ?? ''),
    }
}

export type Payment = ReturnType<typeof readPayment>
export type Draft = Pick<Payment, 'name' | 'icon' | 'notify_domain' | 'handling_fee_fixed' | 'handling_fee_percent'>

export function draftFor(row?: Payment): Draft {
    return {
        name: row?.name ?? '', icon: row?.icon ?? '', notify_domain: row?.notify_domain ?? '',
        handling_fee_fixed: row?.handling_fee_fixed ?? '', handling_fee_percent: row?.handling_fee_percent ?? '',
    }
}

type Value = string | number | null
export interface Field {
    key: string
    label: string
    description: string
    value: Value
    secret: boolean
    required: boolean
}

const credentials = /key|token|password|secret|signature|credential|(?:^|_)[sp]k(?:_|$)|密钥|私钥|密码/i

export function readSchema(raw: unknown): Field[] {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError()
    const fields: Field[] = []
    for (const [key, spec] of Object.entries(raw)) {
        if (!spec || typeof spec !== 'object' || ['__proto__', 'constructor', 'prototype'].includes(key)) throw new TypeError()
        const { type, label, description, value } = spec
        // Alerts are provider HTML. They are neither input fields nor trusted markup.
        if (type === 'alert') continue
        if (!['input', 'text', 'string', 'password', 'secret', 'number', ''].includes(type ?? '') ||
            (value != null && typeof value !== 'string' && typeof value !== 'number') ||
            (label != null && typeof label !== 'string') ||
            (description != null && typeof description !== 'string')) throw new TypeError()
        fields.push({
            key, label: label || key, description: description ?? '', value: value ?? null,
            required: !!spec.required, secret: type === 'password' || type === 'secret' || !!spec.secret ||
                !!spec.sensitive || credentials.test(key) || credentials.test(label ?? ''),
        })
    }
    if (!fields.length) throw new TypeError()
    return fields
}

function decimal(text: string) {
    const input = text.trim().replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) & 15)).replace('٫', '.')
    if (!input) return null
    return /^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(input) ? Number(input) : NaN
}

export type Edits = Record<string, string | null>

export function validate(draft: Draft, fields: Field[], edits: Edits) {
    const { t } = window.adminI18n
    const errors: Record<string, string> = {}
    const name = draft.name.trim()
    const icon = draft.icon.trim() || null
    const domain = draft.notify_domain.trim() || null
    const percent = decimal(draft.handling_fee_percent)
    const fixed = decimal(draft.handling_fee_fixed)
    const cents = fixed == null ? null : Math.round(fixed * 100)
    if (!name) errors.name = t('显示名称不能为空')
    else if (Array.from(name).length > 255) errors.name = message('longName')
    if (icon && Array.from(icon).length > 255) errors.icon = message('longName')
    if (domain) {
        try {
            const url = new URL(domain)
            if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.search || url.hash ||
                Array.from(domain).length > 128) errors.notify_domain = t('自定义通知域名格式有误')
        } catch { errors.notify_domain = t('自定义通知域名格式有误') }
    }
    if (percent != null && (!Number.isFinite(percent) || percent < 0.1 || percent > 100)) {
        errors.handling_fee_percent = t('百分比手续费范围须在0.1-100之间')
    }
    if (cents != null && (!Number.isSafeInteger(cents) || cents > 2147483647)) {
        errors.handling_fee_fixed = t('固定手续费格式有误')
    }
    // Saving replaces the whole config. Include only this schema, retaining untouched defaults (including 0).
    const config = Object.fromEntries(fields.map(field => {
        const value = Object.hasOwn(edits, field.key) ? edits[field.key] : field.value
        if (field.required && !String(value ?? '').trim()) {
            errors['config.' + field.key] = tr('Enter a value.', 'مقدار را وارد کنید.', '请填写此项。')
        }
        return [field.key, value]
    }))
    if (!Object.values(config).some(value => String(value ?? '').trim()) && fields[0]) {
        errors['config.' + fields[0].key] = t('配置参数不能为空')
    }
    return {
        errors,
        payload: { name, icon, notify_domain: domain, handling_fee_percent: percent, handling_fee_fixed: cents, config },
    }
}
