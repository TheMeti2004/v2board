import { tr } from '../../api'
import { message } from '../Plans/messages'

export const actions = {
    block: '禁止访问(域名目标)',
    block_ip: '禁止访问(IP目标)',
    block_port: '禁止访问(端口目标)',
    protocol: '禁止访问(协议)',
    dns: '指定DNS服务器进行解析',
    route: '指定出站服务器(域名目标)',
    route_ip: '指定出站服务器(IP目标)',
    default_out: '自定义默认出站',
}

export interface Route {
    id: number
    remarks: string
    match: string[]
    action: keyof typeof actions
    action_value: string | null
}

export function readRoutes(data: unknown): Route[] {
    if (!Array.isArray(data)) throw new TypeError('Invalid route list')
    const ids = new Set<number>()
    return data.map(row => {
        const id = Number(row.id)
        if (!Number.isSafeInteger(id) || id < 1 || ids.has(id) || typeof row.remarks !== 'string' ||
            typeof row.action !== 'string' || !Object.hasOwn(actions, row.action) ||
            (row.action_value != null && typeof row.action_value !== 'string')) throw new TypeError('Invalid route')
        ids.add(id)
        // Only old records have a comma-delimited string. An array element may contain literal commas.
        const lines: unknown = typeof row.match === 'string' ? row.match.split(',') : row.match
        if (!Array.isArray(lines) || lines.some(line => typeof line !== 'string')) throw new TypeError('Invalid matches')
        return { id, remarks: row.remarks, match: lines.filter(line => line.trim()),
            action: row.action, action_value: row.action_value ?? null }
    })
}

export function isOutbound(action: string) {
    return action === 'route' || action === 'route_ip' || action === 'default_out'
}

export function draftFor(row?: Route) {
    return {
        remarks: row?.remarks ?? '',
        match: row?.match.join('\n') ?? '',
        action: row?.action ?? '',
        dns: row?.action === 'dns' ? row.action_value ?? '' : '',
        outbound: row && isOutbound(row.action) ? row.action_value ?? '' : '',
    }
}

export function routeFields({ remarks, action, match, dns, outbound }: ReturnType<typeof draftFor>) {
    return {
        remarks: remarks.trim(),
        action,
        match: action === 'default_out' ? [] : match.split(/\r\n?|\n/).map(line => line.trim()).filter(Boolean),
        action_value: action === 'dns' ? dns.trim() : isOutbound(action) ? outbound.trim() : null,
    }
}

function validPort(line: string) {
    const range = /^(\d{1,5})(?:-(\d{1,5}))?$/.exec(line)
    if (!range) return false
    const low = Number(range[1]), high = Number(range[2] ?? range[1])
    return low >= 1 && high <= 65535 && low <= high
}

function validOutbound(text: string | null) {
    try {
        const value: unknown = JSON.parse(text ?? '')
        return value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length > 0
    } catch { return false }
}

export function validate({ remarks, action, match, action_value }: ReturnType<typeof routeFields>) {
    const { t } = window.adminI18n
    const errors: Partial<Record<'remarks' | 'match' | 'action' | 'action_value', string>> = {}
    if (!remarks) errors.remarks = t('备注不能为空')
    else if (Array.from(remarks).length > 255) errors.remarks = message('longName')
    if (action !== 'default_out' && !match.length) errors.match = t('匹配值不能为空')
    else if (action === 'block_port' && !match.every(validPort)) {
        errors.match = tr('Enter one port or range per line, from 1 to 65535.',
            'در هر خط یک درگاه یا یک بازه بین ۱ تا ۶۵۵۳۵ وارد کنید.', '每行输入一个端口或端口范围，取值为 1 至 65535。')
    }
    if (!Object.hasOwn(actions, action)) errors.action = t(action ? '动作类型参数有误' : '动作类型不能为空')
    if (action === 'dns' && (!action_value || /\s/.test(action_value))) {
        errors.action_value = t('请输入用于解析的DNS服务器地址')
    } else if (isOutbound(action) && !validOutbound(action_value)) {
        errors.action_value = tr('Enter a nonempty JSON object for the outbound settings.',
            'برای تنظیمات خروجی یک شیء JSON غیرخالی وارد کنید.', '请为出站配置输入非空的 JSON 对象。')
    }
    return errors
}

export function matchHint(action: string) {
    if (action === 'block_port') return '8080\n9000-9010'
    if (action === 'protocol') return 'http\ntls\nquic'
    if (action === 'block_ip' || action === 'route_ip') {
        return tr('192.0.2.1 (exact match)\n192.0.2.0/24 (range)\ngeoip:… (predefined list)',
            '192.0.2.1 (تطبیق دقیق)\n192.0.2.0/24 (بازه)\ngeoip:… (فهرست از پیش تعریف‌شده)',
            '192.0.2.1(单一匹配)\n192.0.2.0/24(范围匹配)\ngeoip:…(预定义列表匹配)')
    }
    return tr('example.test (keyword)\ndomain:example.test (subdomains)\ngeosite:… (predefined list)',
        'example.test (کلیدواژه)\ndomain:example.test (زیردامنه‌ها)\ngeosite:… (فهرست از پیش تعریف‌شده)',
        'example.test(关键字匹配)\ndomain:example.test(子域名匹配)\ngeosite:…(预定义域名列表)')
}
