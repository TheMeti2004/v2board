import { adminGet, tr } from '../../api'
import { fields, type Field, type Option, type Tab, type Values } from './fields'

export type Settings = {
    saved: Values
    configured: Set<string>
    plans: Option[]
    templates: Option[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value)
}

function inputs(rows: Field[]) {
    return rows.flatMap<Field>(field => {
        if (field.action) return []
        if (!field.download) return [field]
        return [field, { name: field.download, kind: 'url', title: field.title }]
    })
}

// Keep only known fields. The presence of a credential is enough to edit settings
// and run tests against the saved configuration. Its value never enters the form.
export async function fetchSettings(signal: AbortSignal) {
    const config = await adminGet<unknown>('config/fetch', {}, signal)
    if (!isRecord(config) || !isRecord(config.site)) throw new TypeError('Invalid settings')
    const saved: Values = {}
    const configured = new Set<string>()
    for (const [tab, rows] of Object.entries(fields)) {
        const data = config[tab]
        if (data === undefined) continue
        if (!isRecord(data)) throw new TypeError('Invalid section')
        for (const { name, kind } of inputs(rows)) {
            const value = data[name]
            if (value == null || value === '') continue
            if (kind === 'secret') {
                configured.add(name)
            } else if (kind === 'list' && Array.isArray(value) && value.every(item => typeof item === 'string')) {
                saved[name] = value.join(',')
            } else if (typeof value === 'string' || typeof value === 'number') {
                saved[name] = String(value)
            } else if (kind === 'switch' && typeof value === 'boolean') {
                saved[name] = value ? '1' : '0'
            } else throw new TypeError('Invalid field')
        }
    }
    return { saved, configured }
}

export async function loadSettings(signal: AbortSignal): Promise<Settings> {
    const [settings, plans, templates] = await Promise.all([
        fetchSettings(signal),
        adminGet<unknown>('plan/fetch', {}, signal),
        adminGet<unknown>('config/getEmailTemplate', {}, signal),
        // Keep the legacy bootstrap contract. User theme selection belongs to ThemeSettings.
        adminGet('config/getThemeTemplate', {}, signal),
    ])
    if (!Array.isArray(plans) || !Array.isArray(templates)) throw new TypeError('Invalid options')
    return {
        ...settings,
        plans: plans.map(plan => {
            if (!isRecord(plan) || !/^[1-9]\d*$/.test(String(plan.id)) || typeof plan.name !== 'string')
                throw new TypeError('Invalid plan')
            return [String(plan.id), plan.name]
        }),
        templates: templates.map(name => {
            if (typeof name !== 'string') throw new TypeError('Invalid template')
            return [name, name]
        }),
    }
}

function digits(text: string) {
    return text.replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) & 15)).replaceAll('٫', '.')
}

function list(text: string) {
    return text.split(/[,،，]/).map(item => item.trim()).filter(Boolean)
}

function validUrl(text: string) {
    try {
        return /^https?:\/\//i.test(text) && !!new URL(text).hostname
    } catch {
        return false
    }
}

function parse(field: Field, input: string, errors: Values) {
    const { name, kind, nullable } = field
    const { t } = window.adminI18n
    const text = input.trim()
    if (kind === 'integer' || kind === 'number') {
        const value = digits(text)
        if (!value && nullable) return null
        if (kind === 'integer' && (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)))) {
            errors[name] = tr('Enter a nonnegative whole number.', 'عدد صحیح صفر یا بزرگ‌تر وارد کنید.', '请输入非负整数。')
        } else if (!/^\d+(\.\d+)?$/.test(value) || !Number.isFinite(Number(value))) {
            errors[name] = tr('Enter a nonnegative number.', 'عدد صفر یا بزرگ‌تر وارد کنید.', '请输入非负数。')
        }
        return Number(value)
    }
    if (kind === 'switch' || (kind === 'select' && name !== 'frontend_theme_color' && name !== 'email_template')) return Number(text)
    if (kind === 'list') {
        if (name !== 'deposit_bounus') return list(text)
        const tiers = list(digits(text))
        if (tiers.some(value => !/^\d+(\.\d+)?:\d+(\.\d+)?$/.test(value))) errors[name] = t(field.placeholder!)
        return tiers
    }
    if (name === 'secure_path' && !/^[A-Za-z0-9_-]{8,}$/.test(text)) {
        errors[name] = tr('Use at least 8 letters, digits, hyphens or underscores.',
            'دست‌کم ۸ نویسه از حروف لاتین، اعداد، خط تیره یا زیرخط وارد کنید.', '请使用至少 8 个英文字母、数字、连字符或下划线。')
    }
    if (!text) return null
    if (kind === 'urls') {
        const urls = list(text)
        if (!urls.length || !urls.every(validUrl)) errors[name] = t('订阅URL格式不正确，必须携带http(s)://')
        return urls.join(',')
    }
    if (kind === 'url' && !validUrl(text)) {
        errors[name] = tr('Enter an HTTP or HTTPS URL.', 'نشانی با HTTP یا HTTPS وارد کنید.', '请输入 HTTP 或 HTTPS 地址。')
    }
    if (name === 'subscribe_path' && !text.startsWith('/')) errors[name] = t('订阅路径必须以/开头')
    if (name === 'server_token' && Array.from(text).length < 16) {
        errors[name] = tr('Use at least 16 characters.', 'دست‌کم ۱۶ نویسه وارد کنید.', '请至少输入 16 个字符。')
    }
    if (name === 'email_from_address' && !/^[^\s@]+@[^\s@]+$/.test(text)) errors[name] = t('邮箱格式不正确')
    return name === 'email_password' ? input : text
}

// A hidden child keeps its draft if the parent is switched back, but we never
// post it while disabled. A blank credential is only present on explicit removal.
export function formState(tab: Tab, settings: Settings, draft: Values) {
    const values = { ...settings.saved, ...draft }
    const visible = fields[tab].filter(field => {
        if (field.action === 'webhook') return Object.hasOwn(draft, 'telegram_bot_token')
            ? !!draft.telegram_bot_token?.trim() : settings.configured.has('telegram_bot_token')
        return !field.when || field.when(values)
    })
    const errors: Values = {}
    const payload: Record<string, string | number | string[] | null> = {}
    for (const field of inputs(visible)) {
        const value = draft[field.name]
        if (value !== undefined) payload[field.name] = parse(field, value, errors)
    }
    if (values.show_subscribe_method === '2' && ('show_subscribe_method' in payload || 'show_subscribe_expire' in payload)
        && !(Number(digits(values.show_subscribe_expire ?? '')) > 0)) {
        errors.show_subscribe_expire = tr('Enter a lifetime of at least one minute.', 'زمان اعتبار باید دست‌کم یک دقیقه باشد.', '有效期须至少为 1 分钟。')
    }
    if (values.commission_distribution_enable === '1' && Object.keys(payload).some(key => key.startsWith('commission_distribution_'))) {
        const total = [1, 2, 3].reduce((sum, level) => sum + Number(digits(values['commission_distribution_l' + level] ?? '')), 0)
        if (total > 100) errors.commission_distribution_l1 = tr('The three shares cannot exceed 100% in total.',
            'مجموع سه سهم نمی‌تواند از ۱۰۰٪ بیشتر شود.', '三级分销比例之和不能超过 100%。')
    }
    return { visible, values, payload, errors, dirty: Object.keys(payload).length > 0 }
}
