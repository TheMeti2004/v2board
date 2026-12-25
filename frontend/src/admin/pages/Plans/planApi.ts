import { get, post } from '../../../shared/http'

export const priceColumns = {
    month_price: '月付',
    quarter_price: '季付',
    half_year_price: '半年付',
    year_price: '年付',
    two_year_price: '两年付',
    three_year_price: '三年付',
    onetime_price: '一次性',
    reset_price: '重置包',
} as const

export type PriceKey = keyof typeof priceColumns
export const priceKeys = Object.keys(priceColumns) as PriceKey[]

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Some database drivers return integer fields as decimal strings.
function integer(value: unknown): number {
    const n = typeof value === 'string' && /^-?\d+$/.test(value) ? Number(value) : value
    if (typeof n !== 'number' || !Number.isSafeInteger(n)) throw new TypeError('Expected an integer')
    return n
}

function nullableInteger(value: unknown) {
    return value === null ? null : integer(value)
}

function flag(value: unknown) {
    if (value === true || value === 1 || value === '1') return true
    if (value === false || value === 0 || value === '0') return false
    throw new TypeError('Invalid plan status')
}

function readPlan(row: unknown) {
    if (!isRecord(row) || typeof row.name !== 'string') throw new TypeError('Invalid plan')
    if (row.content != null && typeof row.content !== 'string') throw new TypeError('Invalid description')
    return {
        id: integer(row.id),
        sort: nullableInteger(row.sort),
        show: flag(row.show),
        renew: flag(row.renew),
        name: row.name,
        content: row.content ?? '',
        count: integer(row.count),
        transfer: integer(row.transfer_enable),
        deviceLimit: nullableInteger(row.device_limit),
        // A missing limit must not be interpreted as permission to clear it.
        speedLimit: nullableInteger(row.speed_limit),
        capacityLimit: nullableInteger(row.capacity_limit),
        resetMethod: nullableInteger(row.reset_traffic_method),
        prices: priceKeys.map(key => ({ key, amount: nullableInteger(row[key]) })),
        groupId: integer(row.group_id),
    }
}

export async function fetchRows(signal: AbortSignal) {
    const plans = await get(`${window.settings.secure_path}/plan/fetch`, signal)
    if (!Array.isArray(plans)) throw new TypeError('Invalid plan list')
    const rows = plans.map(readPlan)
    if (new Set(rows.map(p => p.id)).size !== rows.length) throw new TypeError('Duplicate plan IDs')
    return rows
}

export async function fetchGroups(signal: AbortSignal) {
    const groups = await get(`${window.settings.secure_path}/server/group/fetch`, signal)
    if (!Array.isArray(groups)) throw new TypeError('Invalid group list')
    const groupNames = new Map<number, string>()
    for (const group of groups) {
        if (!isRecord(group) || typeof group.name !== 'string') throw new TypeError('Invalid group')
        groupNames.set(integer(group.id), group.name)
    }
    return groupNames
}

export async function fetchPlans(signal: AbortSignal) {
    const [user, plans, groupNames, config] = await Promise.all([
        get('user/info', signal),
        fetchRows(signal),
        fetchGroups(signal),
        get(`${window.settings.secure_path}/config/fetch?key=site`, signal),
    ])
    if (!isRecord(user) || typeof user.email !== 'string' || !isRecord(config) ||
        !isRecord(config.site) ||
        (config.site.currency !== null && typeof config.site.currency !== 'string') ||
        (config.site.currency_symbol !== null && typeof config.site.currency_symbol !== 'string')) {
        throw new TypeError('Invalid admin or site response')
    }
    return { email: user.email, plans, groupNames,
        currency: config.site.currency?.trim() ?? '', symbol: config.site.currency_symbol?.trim() ?? '' }
}

export async function write(
    endpoint: 'plan/save' | 'plan/update' | 'plan/drop' | 'plan/sort' | 'server/group/save',
    body: object, signal: AbortSignal,
) {
    const accepted = await post(`${window.settings.secure_path}/${endpoint}`, body, signal)
    if (accepted !== true) throw new Error('Unconfirmed write')
}

export type Plan = ReturnType<typeof readPlan>
export type PlanData = Awaited<ReturnType<typeof fetchPlans>>
export type PlanState = { status: 'loading' } | { status: 'error' } | { status: 'ready', data: PlanData }
