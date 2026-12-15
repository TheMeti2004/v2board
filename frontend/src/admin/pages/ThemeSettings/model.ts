import { adminGet, adminPost, tr } from '../../api'

export type Values = Record<string, unknown>
export type Field = {
    name: string
    type: string
    label: string
    placeholder: string
    options: [string, string][]
    initial: unknown
}
export type Theme = { key: string, name: string, description: string, fields: Field[] }
export type Catalog = { active: string, themes: Theme[] }

function isRecord(value: unknown): value is Values {
    return !!value && typeof value === 'object' && !Array.isArray(value)
}

// Only translate known schema labels. Theme names, custom copy and option values are data.
const labels = new Set(['主题色', '背景', '边栏风格', '奶绿色', '黑色', '暗蓝色', '亮', '暗'])
function label(value: unknown, fallback = '') {
    const { t } = window.adminI18n
    if (typeof value !== 'string' || !value) return fallback
    if (labels.has(value)) return t(value)
    switch (value) {
        case '默认主题': return tr('Default theme', 'قالب پیش‌فرض', value)
        case '默认(蓝色)': return tr('Default (blue)', 'پیش‌فرض (آبی)', value)
        case '顶部风格': return tr('Header style', 'سبک نوار بالایی', value)
        case '自定义页脚HTML': return tr('Custom footer HTML', 'کد HTML پانوشت', value)
        case '请选择主题颜色': return tr('Choose a theme color', 'رنگ قالب را انتخاب کنید', value)
        case '请输入背景图片URL': return tr('Enter a background image URL', 'نشانی تصویر پس‌زمینه را وارد کنید', value)
        case '请选择边栏风格': return tr('Choose a sidebar style', 'سبک نوار کناری را انتخاب کنید', value)
        case '请选择顶部风格': return tr('Choose a header style', 'سبک نوار بالایی را انتخاب کنید', value)
        case '可以实现客服JS代码的加入等': return tr('You can add a support chat script here.', 'می‌توانید کد گفت‌وگوی پشتیبانی را اینجا اضافه کنید.', value)
        default: return value
    }
}

function readField(field: unknown): Field {
    if (!isRecord(field) || typeof field.field_name !== 'string' || !field.field_name ||
        typeof field.field_type !== 'string') throw new TypeError('Invalid theme field')
    const options = field.select_options
    return {
        name: field.field_name, type: field.field_type, label: label(field.label, field.field_name),
        placeholder: label(field.placeholder), initial: field.default_value ?? '',
        options: isRecord(options) || Array.isArray(options)
            ? Object.entries(options).map(([key, text]) => [key, label(text, key)]) : [],
    }
}

export async function fetchThemes(signal: AbortSignal): Promise<Catalog> {
    const data = await adminGet<unknown>('theme/getThemes', {}, signal)
    if (!isRecord(data) || typeof data.active !== 'string' || !(isRecord(data.themes) || Array.isArray(data.themes)))
        throw new TypeError('Invalid theme list')
    const themes = Object.entries(data.themes).map(([key, item]) => {
        if (!key || !isRecord(item) || !Array.isArray(item.configs)) throw new TypeError('Invalid theme')
        return {
            key, name: typeof item.name === 'string' && item.name ? item.name : key,
            description: label(item.description), fields: item.configs.map(readField),
        }
    })
    return { active: data.active, themes }
}

export async function fetchValues(theme: Theme, signal: AbortSignal): Promise<Values> {
    const values = await adminPost<unknown>('theme/getThemeConfig', { name: theme.key }, signal)
    if (!isRecord(values) && !(Array.isArray(values) && !values.length)) throw new TypeError('Invalid theme settings')
    // An updated schema can introduce new fields. Never replace saved zeroes or empty strings with defaults.
    const defaults = Object.fromEntries(theme.fields.map(field => [field.name, field.initial]))
    return { ...defaults, ...values }
}

export async function saveValues(theme: Theme, values: Values, signal: AbortSignal): Promise<Values> {
    // The existing endpoint takes base64 of UTF-8 JSON, including potentially long custom HTML.
    let binary = ''
    for (const byte of new TextEncoder().encode(JSON.stringify(values))) binary += String.fromCharCode(byte)
    const result = await adminPost<unknown>('theme/saveThemeConfig', { name: theme.key, config: btoa(binary) }, signal)
    if (!isRecord(result) || !theme.fields.every(field => Object.hasOwn(result, field.name)))
        throw new TypeError('Unconfirmed theme save')
    return { ...values, ...result }
}
