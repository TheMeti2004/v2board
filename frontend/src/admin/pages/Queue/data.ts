import { useEffect, useState } from 'react'
import { adminGet } from '../../api'

const pollInterval = 3000

function metric(value: unknown) {
    const number = typeof value === 'string' && value.trim() ? Number(value) : value
    if (typeof number !== 'number' || !Number.isFinite(number) || number < 0) throw new TypeError('Invalid queue metric')
    return number
}

export async function getStats(signal: AbortSignal) {
    const data = await adminGet<Record<string, unknown>>('system/getQueueStats', {}, signal)
    if (typeof data?.status !== 'boolean') throw new TypeError('Invalid queue status')
    return {
        jobsPerMinute: metric(data.jobsPerMinute),
        recentJobs: metric(data.recentJobs),
        failedJobs: metric(data.failedJobs),
        status: data.status,
    }
}

export async function getWorkload(signal: AbortSignal) {
    const rows = await adminGet<Record<string, unknown>[]>('system/getQueueWorkload', {}, signal)
    if (!Array.isArray(rows)) throw new TypeError('Invalid workload')
    return rows.filter(row => row.name !== 'default').map(row => {
        if (typeof row.name !== 'string' || !row.name.trim()) throw new TypeError('Invalid queue name')
        return {
            name: row.name,
            processes: metric(row.processes),
            length: metric(row.length),
            wait: metric(row.wait),
        }
    })
}

// Keep the two feeds independent and skip ticks while a request is still in flight.
export function useQueuePoll<T>(load: (signal: AbortSignal) => Promise<T>) {
    const [state, setState] = useState<{ data?: T, failed?: boolean }>({})
    const [attempt, setAttempt] = useState(0)

    useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        let pending = false
        async function poll() {
            if (pending || signal.aborted) return
            pending = true
            try {
                const data = await load(signal)
                if (!signal.aborted) setState({ data })
            } catch {
                if (!signal.aborted) setState({ failed: true })
            } finally {
                pending = false
            }
        }
        void poll()
        const timer = window.setInterval(poll, pollInterval)
        return () => {
            window.clearInterval(timer)
            controller.abort()
        }
    }, [load, attempt])

    return { ...state, retry: () => { setState({}); setAttempt(n => n + 1) } }
}
