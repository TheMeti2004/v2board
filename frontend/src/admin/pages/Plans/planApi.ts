import { get } from '../../../shared/http'

export const priceColumns = {
    month_price: '月付',
    quarter_price: '季付',
    half_year_price: '半年付',
    year_price: '年付',
    two_year_price: '两年付',
    three_year_price: '三年付',
    onetime_price: '一次性',
    reset_price: '重置包',
}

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
    return {
        id: integer(row.id),
        sort: nullableInteger(row.sort),
        show: flag(row.show),
        renew: flag(row.renew),
        name: row.name,
        count: integer(row.count),
        transfer: integer(row.transfer_enable),
        deviceLimit: nullableInteger(row.device_limit),
        prices: Object.keys(priceColumns).map(key => ({ key, amount: nullableInteger(row[key]) })),
        groupId: integer(row.group_id),
    }
}

export async function fetchPlans(signal: AbortSignal) {
    const base = window.settings.secure_path
    const [user, plans, groups] = await Promise.all([
        get('user/info', signal),
        get(`${base}/plan/fetch`, signal),
        get(`${base}/server/group/fetch`, signal),
    ])
    if (!isRecord(user) || typeof user.email !== 'string' || !Array.isArray(plans) || !Array.isArray(groups)) {
        throw new TypeError('Invalid plan list response')
    }
    const groupNames = new Map<number, string>()
    for (const group of groups) {
        if (!isRecord(group) || typeof group.name !== 'string') throw new TypeError('Invalid group')
        groupNames.set(integer(group.id), group.name)
    }
    return { email: user.email, plans: plans.map(readPlan), groupNames }
}

export type PlanData = Awaited<ReturnType<typeof fetchPlans>>
export type PlanState = { status: 'loading' } | { status: 'error' } | { status: 'ready', data: PlanData }
