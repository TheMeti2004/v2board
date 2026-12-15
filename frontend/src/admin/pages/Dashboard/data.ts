import { useEffect, useState } from 'react'
import { adminGet } from '../../api'

// Each block owns its request and retry. A slow chart never delays the totals or shortcuts.
export function useSection<T>(load: (signal: AbortSignal) => Promise<T>) {
    const [data, setData] = useState<T>()
    const [failed, setFailed] = useState(false)
    const [attempt, setAttempt] = useState(0)
    useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        load(signal).then(result => {
            if (!signal.aborted) setData(result)
        }).catch(() => {
            if (!signal.aborted) setFailed(true)
        })
        return () => controller.abort()
    }, [load, attempt])
    return { data, failed, retry: () => { setFailed(false); setAttempt(n => n + 1) } }
}

// Horizon's admin middleware expects the same token, but the response is not a V1 envelope.
export async function queueRunning(signal: AbortSignal) {
    const token = localStorage.getItem('authorization')
    if (!token) throw new Error('Missing session')
    const response = await fetch('/monitor/api/stats', {
        signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
        credentials: 'same-origin', cache: 'no-store', redirect: 'error',
        headers: {
            Accept: 'application/json', Authorization: token,
            'Content-Language': window.adminI18n.locale === 'zh-CN' ? 'zh-CN' : 'en-US',
        },
    })
    if (signal.aborted || token !== localStorage.getItem('authorization')) throw new Error('Session changed')
    // Horizon permissions are independent of the Laravel admin session.
    if (!response.ok) throw new Error('Queue unavailable')
    const payload: unknown = await response.json()
    if (!payload || typeof payload !== 'object' || !('status' in payload) || typeof payload.status !== 'string')
        throw new TypeError('Invalid queue status')
    return payload.status === 'running'
}

function numeric(value: unknown) {
    const result = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
    if (typeof result !== 'number' || !Number.isFinite(result)) throw new TypeError('Invalid statistic')
    return result
}

export async function currency(signal: AbortSignal) {
    const config = await adminGet<{ site: { currency: string } }>('config/fetch', { key: 'site' }, signal)
    if (typeof config.site.currency !== 'string' || !config.site.currency.trim()) throw new TypeError('Invalid currency')
    return config.site.currency
}

export async function overview(signal: AbortSignal) {
    const row = await adminGet<Record<string, unknown>>('stat/getOverride', {}, signal)
    const money = (value: unknown) => (numeric(value) / 100).toFixed(2)
    return {
        tickets: numeric(row.ticket_pending_total),
        commissions: numeric(row.commission_pending_total),
        online: numeric(row.online_user),
        today: money(row.day_income),
        registrations: numeric(row.day_register_total),
        month: money(row.month_income),
        lastMonth: money(row.last_month_income),
        lastPayout: money(row.commission_last_month_payout),
        newUsers: numeric(row.month_register_total),
    }
}

export async function orders(signal: AbortSignal) {
    const rows = await adminGet<{ type: string, value: number, date: string }[]>('stat/getOrder', {}, signal)
    if (!Array.isArray(rows)) throw new TypeError('Invalid orders')
    const dates = new Set<string>()
    const series = new Map<string, Map<string, number>>()
    for (const row of rows) {
        if (typeof row.date !== 'string' || typeof row.type !== 'string') throw new TypeError('Invalid order')
        dates.add(row.date)
        const values = series.get(row.type) ?? new Map<string, number>()
        // getOrder returns amounts in whole currency units, unlike getOverride.
        values.set(row.date, numeric(row.value))
        series.set(row.type, values)
    }
    return { dates: [...dates], series: [...series] }
}

function ranking(path: string, field: 'email' | 'server_name') {
    return async (signal: AbortSignal) => {
        const rows = await adminGet<Record<string, unknown>[]>(path, {}, signal)
        if (!Array.isArray(rows)) throw new TypeError('Invalid ranking')
        return rows.map(row => {
            const name = row[field]
            return { name: typeof name === 'string' ? name : '—', total: numeric(row.total) }
        })
    }
}

export const rankings = [
    { title: '今日节点流量排行', id: 'serverTodayRankChart', load: ranking('stat/getServerTodayRank', 'server_name') },
    { title: '昨日节点流量排行', id: 'serverLastRankChart', load: ranking('stat/getServerLastRank', 'server_name') },
    { title: '今日用户流量排行', id: 'userTodayRankChart', load: ranking('stat/getUserTodayRank', 'email') },
    { title: '昨日用户流量排行', id: 'userLastRankChart', load: ranking('stat/getUserLastRank', 'email') },
]
