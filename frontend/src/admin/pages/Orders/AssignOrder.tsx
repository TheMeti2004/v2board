import { useEffect, useRef, useState } from 'react'
import { adminGet, adminPost, tr } from '../../api'
import { AdminModal } from '../../components/GroupDialog'
import { previewLabels } from '../../locales/preview'
import { message } from '../Plans/messages'
import { useUnsavedChanges } from '../Plans/usePlanActions'
import { orderError, periods } from './model'

interface Props {
    email?: string
    onAssigned: () => void
    onClose: () => void
}

interface Option { id: number, name: string }

export function AssignOrder({ email, onAssigned, onClose }: Props) {
    const { t } = window.adminI18n
    const [plans, setPlans] = useState<Option[]>()
    const [failed, setFailed] = useState(false)
    const [attempt, setAttempt] = useState(0)
    const [symbol, setSymbol] = useState('')
    const [busy, setBusy] = useState(false)
    const [dirty, setDirty] = useState(false)
    const [error, setError] = useState('')
    const form = useRef<HTMLFormElement>(null)
    const lock = useRef(false)
    useUnsavedChanges(dirty || busy)

    useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        adminGet<Option[]>('plan/fetch', {}, signal).then(rows => {
            if (!Array.isArray(rows)) throw new TypeError()
            if (!signal.aborted) setPlans(rows)
        }).catch(() => { if (!signal.aborted) setFailed(true) })
        adminGet<{ site: { currency_symbol: string } }>('config/fetch', { key: 'site' }, signal)
            .then(({ site }) => { if (!signal.aborted) setSymbol(site.currency_symbol) })
            .catch(() => { /* The currency label is optional. */ })
        return () => controller.abort()
    }, [attempt])

    async function assign() {
        if (lock.current || !plans || !form.current?.reportValidity()) return
        const data = new FormData(form.current)
        const plan_id = Number(data.get('plan_id'))
        const period = String(data.get('period'))
        const raw = String(data.get('total_amount')).trim()
            .replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) & 15)).replace('٫', '.')
        const cents = Math.round(Number(raw) * 100)
        if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(raw) || cents > 2147483647) {
            setError(tr('Enter an amount between 0 and 21474836.47 with up to two decimals.',
                'مبلغی بین ۰ تا ۲۱۴۷۴۸۳۶٫۴۷ با حداکثر دو رقم اعشار وارد کنید.', '请输入 0 到 21474836.47 之间的金额，最多两位小数。'))
            form.current.querySelector<HTMLInputElement>('[name=total_amount]')?.focus()
            return
        }
        if (!plans.some(plan => Number(plan.id) === plan_id) || !Object.hasOwn(periods, period)) return
        lock.current = true
        setBusy(true)
        setError('')
        try {
            const result = await adminPost<string>('order/assign', {
                email: String(data.get('email')).trim(), plan_id, period, total_amount: cents,
            })
            if (typeof result !== 'string' || !result) throw new Error()
            onAssigned()
        } catch (reason) {
            const warning = orderError(reason)
            setError(warning)
            lock.current = warning === message('unknown')
            setBusy(false)
        }
    }

    return (
        <AdminModal kind="confirm" title={t('订单分配')} busy={busy} submit={t('确定')}
            onSubmit={assign} disabled={!plans?.length || lock.current}
            onClose={() => { if (!dirty || window.confirm(message('unsaved'))) onClose() }}
            feedback={error && <div role="alert" className="ant-alert ant-alert-error">{error}</div>}>
            <form ref={form} onChange={() => setDirty(true)} onSubmit={event => { event.preventDefault(); void assign() }}>
                <div className="form-group">
                    <label htmlFor="order-email">{t('用户邮箱')}</label>
                    <input id="order-email" name="email" type="email" required disabled={busy} defaultValue={email}
                        className="ant-input" dir="ltr" placeholder={t('请输入用户邮箱')} />
                </div>
                <div className="form-group">
                    <label htmlFor="order-plan">{t('请选择订阅')}</label>
                    <select id="order-plan" name="plan_id" className="ant-input" required disabled={busy || !plans?.length}>
                        <option value="">{t(!plans && !failed ? '正在加载' : '请选择订阅')}</option>
                        {plans?.map(plan => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
                    </select>
                    {failed && <div role="alert">{t('请求失败')} <button type="button" className="ant-btn"
                        onClick={() => { setFailed(false); setAttempt(attempt + 1) }}>{previewLabels().retry}</button></div>}
                    {plans?.length === 0 && <div role="status">{t('暂无数据')}</div>}
                </div>
                <div className="form-group">
                    <label htmlFor="order-period">{t('请选择周期')}</label>
                    <select id="order-period" name="period" required className="ant-input" disabled={busy}>
                        <option value="">{t('请选择周期')}</option>
                        {Object.entries(periods).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
                    </select>
                </div>
                <div className="form-group">
                    <label htmlFor="order-amount">{t('支付金额')}</label>
                    <div className="ant-input-group" dir="ltr">
                        <input id="order-amount" name="total_amount" className="ant-input" required disabled={busy}
                            inputMode="decimal" placeholder={t('请输入需要支付的金额')} />
                        {symbol && <span className="ant-input-group-addon">{symbol}</span>}
                    </div>
                </div>
            </form>
        </AdminModal>
    )
}
