import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { adminGet, adminPost, tr } from '../../api'
import { AdminModal } from '../../components/GroupDialog'
import { previewLabels } from '../../locales/preview'
import { message } from '../Plans/messages'
import { useUnsavedChanges } from '../Plans/usePlanActions'
import { gatewayText } from './gatewayText'
import { draftFor, readSchema, validate, type Draft, type Edits, type Field, type Payment } from './model'

interface Props {
    row?: Payment
    busy: boolean
    disabled: boolean
    feedback: ReactNode
    onClose: () => void
    save: (payload: object) => void
}

export function PaymentEditor({ row, busy, disabled, feedback, onClose, save }: Props) {
    const { t } = window.adminI18n
    const form = useRef<HTMLFormElement>(null)
    const [initial] = useState(() => draftFor(row))
    const [draft, setDraft] = useState(initial)
    const [methods, setMethods] = useState<string[]>()
    const [payment, setPayment] = useState('')
    const [fields, setFields] = useState<Field[]>()
    const [edits, setEdits] = useState<Edits>({})
    const [failed, setFailed] = useState(false)
    const [attempt, setAttempt] = useState(0)
    const [submitted, setSubmitted] = useState(false)

    useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        async function load() {
            if (!methods) {
                const list = await adminGet<string[]>('payment/getPaymentMethods', {}, signal)
                if (signal.aborted) return
                if (!Array.isArray(list) || list.some(method => typeof method !== 'string' || !method)) throw new TypeError()
                setMethods(list)
                setPayment(row?.payment ?? list[0] ?? '')
            } else if (payment && methods.includes(payment)) {
                // PaymentService hydrates by ID even when switching to an unrelated gateway.
                const body = { payment, ...(row?.payment === payment && { id: row.id }) }
                const schema = await adminPost('payment/getPaymentForm', body, signal)
                if (!signal.aborted) setFields(readSchema(schema))
            }
        }
        load().catch(() => { if (!signal.aborted) setFailed(true) })
        return () => controller.abort()
    }, [row, methods, payment, attempt])

    const dirty = JSON.stringify(draft) !== JSON.stringify(initial) ||
        (!!methods && payment !== (row?.payment ?? methods[0] ?? '')) || Object.keys(edits).length > 0
    useUnsavedChanges(dirty || busy)

    function select(next: string) {
        setPayment(next)
        setFields(undefined)
        setEdits({})
        setFailed(false)
        setSubmitted(false)
    }

    const { errors, payload } = validate(draft, fields ?? [], edits)
    function submit() {
        if (disabled || !fields) return
        setSubmitted(true)
        const invalid = Object.keys(errors)[0]
        if (invalid) {
            const input = form.current?.elements.namedItem(invalid)
            if (input instanceof HTMLElement) input.focus()
        } else save({ ...payload, payment, ...(row && { id: row.id }) })
    }

    function control(name: string) {
        return {
            id: 'payment-' + name, name, 'data-testid': 'payment-' + name, className: 'ant-input', disabled,
            'aria-invalid': submitted && !!errors[name],
            'aria-describedby': submitted && errors[name] ? 'payment-error-' + name : undefined,
        }
    }

    function common(name: keyof Draft) {
        return {
            ...control(name), value: draft[name],
            onChange: ({ target }: ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, [name]: target.value }),
        }
    }

    function field(name: string, label: string, input: ReactNode) {
        return <div key={name} className="form-group">
            <label htmlFor={'payment-' + name}>{label}</label>
            {input}
            {submitted && errors[name] && <div role="alert" className="text-danger" id={'payment-error-' + name}>
                {errors[name]}
            </div>}
        </div>
    }

    function gatewayField({ key, label, description, required, value, secret }: Field) {
        const name = 'config.' + key
        const configured = secret && value !== null && value !== ''
        const removing = edits[key] === null
        function edit(next: string | null) {
            const changes = { ...edits }
            if (next === (secret ? '' : String(value ?? ''))) delete changes[key]
            else changes[key] = next
            setEdits(changes)
        }
        return field(name, gatewayText(label), <>
            <input {...control(name)} type={secret ? 'password' : 'text'} autoComplete={secret ? 'new-password' : 'off'}
                dir={secret ? 'ltr' : 'auto'} required={required && !configured} disabled={disabled || removing}
                value={edits[key] ?? (secret ? '' : value ?? '')} onChange={event => edit(event.target.value)}
                placeholder={configured && !removing
                    ? tr('Configured. Enter a replacement to change it.', 'برای تغییر، مقدار جدید را وارد کنید.', '已设置，输入新值即可替换。')
                    : gatewayText(description)} />
            {configured && !required && <label className="mt-1 mb-0">
                <input type="checkbox" checked={removing} disabled={disabled}
                    onChange={event => edit(event.target.checked ? null : '')} />
                {' '}{tr('Remove saved value', 'حذف مقدار ذخیره‌شده', '删除已保存的值')}
            </label>}
        </>)
    }

    const feeHint = t('在订单金额基础上附加手续费')
    return <AdminModal kind="payment" title={t(row ? '编辑支付方式' : '添加支付方式')} submit={t(row ? '保存' : '添加')}
        busy={busy} disabled={disabled || !fields} feedback={feedback} onSubmit={submit}
        onClose={() => { if (!dirty || window.confirm(message('unsaved'))) onClose() }}>
        <form ref={form} autoComplete="off" noValidate onSubmit={event => { event.preventDefault(); submit() }}>
            {field('name', t('显示名称'), <input {...common('name')} required dir="auto" maxLength={255}
                placeholder={t('用于前端显示使用')} />)}
            {field('icon', t('图标URL(选填)'), <input {...common('icon')} type="url" dir="ltr" maxLength={255}
                placeholder={t('用于前端显示使用(https://x.com/icon.svg)')} />)}
            {field('notify_domain', t('自定义通知域名(选填)'), <input {...common('notify_domain')} type="url" dir="ltr"
                maxLength={128} placeholder={t('网关的通知将会发送到该域名(https://x.com)')} />)}
            <div className="row">
                <div className="col-6">
                    {field('handling_fee_percent', t('百分比手续费(选填)'), <span className="ant-input-affix-wrapper" dir="ltr">
                        <input {...common('handling_fee_percent')} inputMode="decimal" placeholder={feeHint} />
                        <span className="ant-input-suffix">%</span>
                    </span>)}
                </div>
                <div className="col-6">
                    {field('handling_fee_fixed', t('固定手续费(选填)'), <input {...common('handling_fee_fixed')}
                        inputMode="decimal" dir="ltr" placeholder={feeHint} />)}
                </div>
            </div>
            {field('payment', t('接口文件'), <select {...control('payment')} required value={payment}
                disabled={disabled || !methods?.length} onChange={event => select(event.target.value)}>
                {payment && !methods?.includes(payment) && <option value={payment} disabled>{payment}</option>}
                {methods?.map(method => <option key={method} value={method}>{method}</option>)}
            </select>)}
            {failed ? <div role="alert" className="ant-alert ant-alert-error">
                {t('请求失败')}{' '}
                <button type="button" className="ant-btn" onClick={() => {
                    setFailed(false)
                    setAttempt(n => n + 1)
                }}>{previewLabels().retry}</button>
            </div> : methods && !methods.includes(payment) ? <p role="alert">
                {t('支付方式不存在')}
            </p> : fields ? fields.map(gatewayField) : <p role="status">{t('正在加载')}</p>}
            {payment.includes('Paytaro') && <div className="alert alert-warning mb-0" role="note">
                {t('客服TG')} <a href="https://t.me/paytaro" target="_blank" rel="noopener noreferrer">@paytaro</a><br />
                {t('机器人')} <a href="https://t.me/paytarorobot" target="_blank" rel="noopener noreferrer">@paytarorobot</a><br />
                {t('官方网站')} <a href="https://v3.paytaro.com/#/docs" target="_blank" rel="noopener noreferrer">https://v3.paytaro.com</a>
            </div>}
        </form>
    </AdminModal>
}
