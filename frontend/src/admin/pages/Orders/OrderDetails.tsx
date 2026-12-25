import { useEffect, useState, type ReactNode } from 'react'
import { adminGet, adminPost } from '../../api'
import { showModal } from '../../components/GroupDialog'
import { goFiltered } from '../../components/Records'
import { amount, commissions, cycle, statuses, timestamp, type Order } from './model'

interface Details extends Order {
    callback_no?: string
    balance_amount: number
    discount_amount: number
    refund_amount: number
    surplus_amount: number
    actual_commission_balance: number
    updated_at: number
}

function Email({ email, referrer = false }: { email?: string, referrer?: boolean }) {
    if (!email) return <span role="alert">{window.adminI18n.t('请求失败')}</span>
    const key = referrer ? 'invite_by_email' : 'email'
    return (
        <a dir="ltr" data-testid={'order-' + key} href="#/user"
            title={referrer ? window.adminI18n.t('查看TA邀请的人') : undefined}
            onClick={event => {
                event.preventDefault()
                goFiltered('/user', [{ key, condition: '模糊', value: email }])
            }}>{email}</a>
    )
}

function Row({ label, children }: { label: string, children: ReactNode }) {
    return <div className="order-field"><span>{window.adminI18n.t(label)}</span><bdi>{children}</bdi></div>
}

export function OrderDetails({ row, unit, onClose }: { row: Order, unit: string, onClose: () => void }) {
    const { t } = window.adminI18n
    const [order, setOrder] = useState<Details>()
    const [buyer, setBuyer] = useState<string>()
    const [inviter, setInviter] = useState<string>()
    const [failed, setFailed] = useState(false)
    useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        async function email(id: number) {
            const user = await adminGet<{ email: string }>('user/getUserInfoById', { id }, signal)
            return typeof user.email === 'string' ? user.email : undefined
        }
        async function load() {
            const result = await adminPost<Details>('order/detail', { id: row.id }, signal)
            if (Number(result.id) !== Number(row.id) || result.trade_no !== row.trade_no) throw new Error()
            const [user, referrer] = await Promise.all([
                email(result.user_id).catch(() => undefined),
                result.invite_user_id ? email(result.invite_user_id).catch(() => undefined) : undefined,
            ])
            if (signal.aborted) return
            setBuyer(user)
            setInviter(referrer)
            setOrder(result)
        }
        load().catch(() => { if (!signal.aborted) setFailed(true) })
        return () => controller.abort()
    }, [row])

    return (
        <dialog ref={showModal} className="ant-modal-mask admin-modal" aria-labelledby="order-details"
            onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose() }}>
            <div className="ant-modal">
                <div className="ant-modal-content">
                    <button className="ant-modal-close" type="button" aria-label={t('关闭')} onClick={onClose}>
                        <span className="ant-modal-close-x" aria-hidden="true">✕</span>
                    </button>
                    <div className="ant-modal-header"><div className="ant-modal-title" id="order-details">{t('订单信息')}</div></div>
                    <div className="ant-modal-body">
                        {failed ? <div role="alert">{t('请求失败')}</div> : !order ? <div role="status">{t('正在加载')}</div> : <>
                            <Row label="邮箱"><Email email={buyer} /></Row>
                            <Row label="订单号">{order.trade_no}</Row>
                            <Row label="订单周期">{cycle(order.period)}</Row>
                            <Row label="订单状态">{t(statuses[order.status] ?? '-')}</Row>
                            <Row label="订阅计划">{row.plan_name ?? '-'}</Row>
                            <Row label="回调单号">{order.callback_no || '-'}</Row>
                            <div className="ant-divider ant-divider-horizontal" />
                            <Row label="支付金额">{amount(order.total_amount, unit)}</Row>
                            <Row label="余额支付">{amount(order.balance_amount, unit)}</Row>
                            <Row label="优惠金额">{amount(order.discount_amount, unit)}</Row>
                            <Row label="退回金额">{amount(order.refund_amount, unit)}</Row>
                            <Row label="折抵金额">{amount(order.surplus_amount, unit)}</Row>
                            <div className="ant-divider ant-divider-horizontal" />
                            <Row label="创建时间"><bdi dir="ltr">{timestamp(order.created_at, true)}</bdi></Row>
                            <Row label="更新时间"><bdi dir="ltr">{timestamp(order.updated_at, true)}</bdi></Row>
                            {!!order.invite_user_id && Number(order.status) === 3 && <>
                                <div className="ant-divider ant-divider-horizontal" />
                                <Row label="邀请人"><Email email={inviter} referrer /></Row>
                                <Row label="佣金金额">{amount(order.commission_balance, unit)}</Row>
                                {!!order.actual_commission_balance && <Row label="实际发放">{amount(order.actual_commission_balance, unit)}</Row>}
                                <Row label="佣金状态">{t(commissions[order.commission_status] ?? '-')}</Row>
                            </>}
                        </>}
                    </div>
                </div>
            </div>
        </dialog>
    )
}
