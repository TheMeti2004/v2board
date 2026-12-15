import type { Field } from './Filters'

export const gigabyte = 1024 ** 3
export interface Option { id: number, name: string }
export interface Account {
    id: number
    email: string
    banned: number
    plan_id: number | null
    group_id: number | null
    device_limit: number | null
    transfer_enable: number
    u: number
    d: number
    expired_at: number | null
    balance: number
    commission_balance: number
    created_at: number
    updated_at: number
    is_admin: number
    is_staff: number
    invite_user_id: number | null
    commission_type: number
    commission_rate: number | null
    discount: number | null
    speed_limit: number | null
    remarks: string | null
    invite_user?: { email: string } | null
    plan_name?: string
    t?: number
    alive_ip: number
    ips?: string
    subscribe_url: string
}
export function filterFields(plans: Option[]): Field[] {
    const { t } = window.adminI18n
    const range = ['>=', '>', '<', '<=']
    const contains = ['模糊']
    return [
        { key: 'email', title: t('邮箱'), conditions: contains },
        { key: 'id', title: t('用户ID'), conditions: ['=', ...range], type: 'number' },
        { key: 'plan_id', title: t('订阅'), conditions: ['='], options: [
            { value: 'null', label: t('无订阅') }, ...plans.map(plan => ({ value: String(plan.id), label: plan.name })),
        ] },
        { key: 'transfer_enable', title: t('流量'), conditions: range, type: 'number' },
        { key: 'd', title: t('下行'), conditions: range, type: 'number' },
        { key: 'expired_at', title: t('到期时间'), conditions: range, type: 'date' },
        { key: 'uuid', title: 'UUID', conditions: ['='] },
        { key: 'token', title: 'TOKEN', conditions: ['='] },
        { key: 'banned', title: t('账号状态'), conditions: ['='], options: [
            { value: '0', label: t('正常') }, { value: '1', label: t('封禁') },
        ] },
        { key: 'invite_by_email', title: t('邀请人邮箱'), conditions: contains },
        { key: 'invite_user_id', title: t('邀请人ID'), conditions: ['='], type: 'number' },
        { key: 'remarks', title: t('备注'), conditions: contains },
        { key: 'is_admin', title: t('管理员'), conditions: ['='], options: [
            { value: '1', label: t('是') }, { value: '0', label: t('否') },
        ] },
    ]
}
