import { useEffect, useRef, useState } from 'react'
import { HttpError } from '../../../shared/http'
import { failure, message } from './messages'
import { fetchGroups, fetchRows, write, type Plan, type PlanData } from './planApi'
import type { PlanPayload } from './planFormModel'

export function useUnsavedChanges(active: boolean) {
    useEffect(() => {
        if (!active) return
        const warn = (event: BeforeUnloadEvent) => {
            event.preventDefault()
            event.returnValue = true
        }
        const leave = (event: Event) => {
            if (!window.confirm(message('unsaved'))) event.preventDefault()
            else window.removeEventListener('beforeunload', warn)
        }
        window.addEventListener('beforeunload', warn)
        window.addEventListener('admin:leave-plans', leave)
        return () => {
            window.removeEventListener('beforeunload', warn)
            window.removeEventListener('admin:leave-plans', leave)
        }
    }, [active])
}

export function expired(error: unknown) {
    if (!(error instanceof HttpError) || ![401, 403].includes(error.status)) return false
    window.dispatchEvent(new Event('admin:session-ended'))
    return true
}

function explain(error: unknown) {
    return error instanceof HttpError ? failure(error.status, error.serverMessage) : message('unknown')
}

type Reconcile = (plans: Plan[]) => string | undefined

export function usePlanActions(initial: PlanData) {
    const [data, setData] = useState(initial)
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(false)
    const [needsRefresh, setNeedsRefresh] = useState(false)
    const current = useRef<AbortController | null>(null)
    const unresolved = useRef<Reconcile | undefined>(undefined)
    useEffect(() => () => current.current?.abort(), [])

    // A ref closes the gap between a click and React committing disabled controls.
    async function run<T>(task: (signal: AbortSignal) => Promise<T>, refused: T, readOnly = false) {
        if (current.current || (needsRefresh && !readOnly)) return refused
        const controller = new AbortController()
        current.current = controller
        setBusy(true)
        setError('')
        try {
            return await task(controller.signal)
        } catch (reason) {
            if (!controller.signal.aborted && !expired(reason)) setError(explain(reason))
            return refused
        } finally {
            if (!controller.signal.aborted) setBusy(false)
            current.current = null
        }
    }

    async function reload(signal: AbortSignal, target: 'plans' | 'groups' | 'all', saved: boolean) {
        try {
            const [plans, groupNames] = await Promise.all([
                target === 'groups' ? data.plans : fetchRows(signal),
                target === 'plans' ? data.groupNames : fetchGroups(signal),
            ])
            if (signal.aborted) return null
            setData({ ...data, plans, groupNames })
            setNeedsRefresh(false)
            return { plans, groupNames }
        } catch (reason) {
            if (!signal.aborted && !expired(reason)) {
                setNeedsRefresh(true)
                setError(message(saved ? 'reload' : 'stale'))
            }
            return null
        }
    }

    // Close only a dialog whose original submission already appears in the refreshed list.
    function reconcile(plans: Plan[]) {
        const warning = unresolved.current?.(plans)
        unresolved.current = undefined
        if (warning) setError(warning)
        return Boolean(warning)
    }

    function refresh() {
        return run(async signal => {
            const latest = await reload(signal, 'all', false)
            return !!latest && reconcile(latest.plans)
        }, false, true)
    }

    function change(
        endpoint: Exclude<Parameters<typeof write>[0], 'server/group/save'>,
        body: object, options: { optimistic?: Plan[]; reconcile?: Reconcile } = {},
    ) {
        return run(async signal => {
            const { optimistic } = options
            if (optimistic) setData({ ...data, plans: optimistic })
            try {
                await write(endpoint, body, signal)
            } catch (reason) {
                if (signal.aborted || expired(reason)) return false
                if (optimistic) setData(data)
                setError(explain(reason))
                // A lost response may follow a committed write. Only read to reconcile it.
                if (optimistic || !(reason instanceof HttpError) || reason.status >= 500) {
                    unresolved.current = options.reconcile
                    const latest = await reload(signal, 'plans', false)
                    if (latest) return reconcile(latest.plans)
                }
                return false
            }
            // Never reopen a confirmed save because a subsequent GET failed.
            await reload(signal, 'plans', true)
            return true
        }, false)
    }

    function sort(fromIndex: number, toIndex: number) {
        const plans = [...data.plans]
        const item = plans[fromIndex]
        if (!item || !plans[toIndex] || fromIndex === toIndex) return Promise.resolve(false)
        plans.splice(fromIndex, 1)
        plans.splice(toIndex, 0, item)
        return change('plan/sort', { plan_ids: plans.map(p => p.id) }, { optimistic: plans })
    }

    function save(payload: PlanPayload) {
        if (payload.id) return change('plan/save', payload)
        const previous = new Set(data.plans.map(plan => plan.id))
        return change('plan/save', payload, {
            reconcile: plans => plans.some(plan =>
                !previous.has(plan.id) && plan.name === payload.name &&
                plan.groupId === payload.group_id && plan.transfer === payload.transfer_enable,
            ) ? message('found') : undefined,
        })
    }

    function createGroup(input: string) {
        return run(async signal => {
            const name = input.trim()
            if (!name || name === '0' || Array.from(name).length > 255) {
                setError(Array.from(name).length > 255 ? message('longName') : window.adminI18n.t('组名不能为空'))
                return null
            }
            if ([...data.groupNames.values()].includes(name)) {
                setError(message('groupExists'))
                return null
            }
            let accepted = false
            try {
                await write('server/group/save', { name }, signal)
                accepted = true
            } catch (reason) {
                if (signal.aborted || expired(reason)) return null
                if (reason instanceof HttpError && reason.status < 500) {
                    setError(explain(reason))
                    return null
                }
            }
            const latest = await reload(signal, 'groups', accepted)
            if (!latest) return null
            // The endpoint returns true, not a group ID. Never guess based on list order.
            const candidates = [...latest.groupNames].filter(([id, label]) => !data.groupNames.has(id) && label === name)
            if (candidates.length === 1) return candidates[0]![0]
            setError(message(accepted ? 'ambiguous' : 'unknown'))
            return null
        }, null)
    }

    return {
        data, busy, error, needsRefresh, refresh, createGroup, sort,
        clearError: () => { if (!needsRefresh) setError('') },
        save,
        drop: (plan: Plan) => change('plan/drop', { id: plan.id }, {
            reconcile: plans => plans.some(item => item.id === plan.id) ? undefined : message('gone'),
        }),
        update: (plan: Plan, key: 'show' | 'renew') =>
            change('plan/update', { id: plan.id, [key]: plan[key] ? 0 : 1 }),
    }
}
