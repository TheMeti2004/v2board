import { priceKeys, type Plan, type PlanData, type PriceKey } from './planApi'
import { message } from './messages'

type Limit = 'device_limit' | 'speed_limit' | 'capacity_limit'
export type PlanDraft = Record<PriceKey | Limit | 'name' | 'content' | 'group_id' |
    'transfer_enable' | 'reset_traffic_method', string> & { force_update: boolean }

export type PlanPayload = Record<PriceKey | Limit | 'reset_traffic_method', number | null> & {
    id?: number
    name: string
    content: string
    transfer_enable: number
    group_id: number
    force_update?: 1
}

type Validation =
    | { payload: PlanPayload; errors?: never }
    | { errors: Partial<Record<keyof PlanDraft, string>>; payload?: never }

function prices<T>(value: (key: PriceKey) => T) {
    return Object.fromEntries(priceKeys.map(key => [key, value(key)])) as Record<PriceKey, T>
}

export function makeDraft(plan?: Plan): PlanDraft {
    return {
        name: plan?.name ?? '',
        content: plan?.content ?? '',
        group_id: String(plan?.groupId ?? ''),
        transfer_enable: String(plan?.transfer ?? ''),
        device_limit: String(plan?.deviceLimit ?? ''),
        speed_limit: String(plan?.speedLimit ?? ''),
        capacity_limit: String(plan?.capacityLimit ?? ''),
        reset_traffic_method: String(plan?.resetMethod ?? ''),
        force_update: false,
        ...prices(key => {
            const amount = plan?.prices.find(price => price.key === key)?.amount
            return amount == null ? '' : String(amount / 100)
        }),
    }
}

function normalize(input: string): string {
    return input.trim().replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) & 15)).replace('٫', '.')
}

const maxInt = 2147483647 // Signed INT in database/install.sql.

export function validateDraft(draft: PlanDraft, data: PlanData, plan?: Plan): Validation {
    const errors: Partial<Record<keyof PlanDraft, string>> = {}
    const { t } = window.adminI18n
    const name = draft.name.trim()
    const group = Number(draft.group_id)
    if (!name) errors.name = t('套餐名称不能为空')
    else if (Array.from(name).length > 255) errors.name = message('longName')
    if (!draft.group_id || !data.groupNames.has(group)) errors.group_id = t('权限组不能为空')

    const number = (key: Limit | 'transfer_enable' | 'reset_traffic_method') => {
        const input = normalize(draft[key])
        if (!input) return null
        if (!/^\d+$/.test(input) || Number(input) > maxInt) errors[key] = message('invalidNumber')
        return Number(input)
    }
    const traffic = number('transfer_enable')
    if (traffic === null) errors.transfer_enable = t('流量不能为空')
    const reset = number('reset_traffic_method')
    if (reset !== null && reset > 4) errors.reset_traffic_method = message('reset')

    const payload: PlanPayload = {
        ...(plan && { id: plan.id }),
        name,
        content: draft.content,
        group_id: group,
        transfer_enable: traffic ?? 0,
        reset_traffic_method: reset,
        device_limit: number('device_limit'),
        speed_limit: number('speed_limit'),
        capacity_limit: number('capacity_limit'),
        ...prices(key => {
            const value = normalize(draft[key])
            if (!value) return null
            // Match the legacy form's Math.round(100 * amount), including extra decimals.
            const cents = Math.round(Number(value) * 100)
            if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) || !Number.isSafeInteger(cents) || cents > maxInt) {
                errors[key] = message('invalidPrice')
            }
            return cents
        }),
    }
    if (plan && draft.force_update) payload.force_update = 1

    return Object.keys(errors).length ? { errors } : { payload }
}
