import { focusInvalidField, TimeField } from '../../components/TimeField'
import { useCurrencySymbol } from '../../useCurrencySymbol'
import { useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { tr } from '../../api'
import { AdminModal } from '../../components/GroupDialog'
import { periods } from '../Orders/model'
import { message } from '../Plans/messages'
import { useUnsavedChanges } from '../Plans/usePlanActions'
import type { Option } from '../Users/accounts'
import { makeDraft, validate, type Coupon, type Draft, type Payload } from './model'

interface Props {
    original?: Coupon
    plans: Option[]
    busy: boolean
    disabled: boolean
    feedback: ReactNode
    close: () => void
    save: (payload: Payload) => void
}

export function CouponEditor({ original, plans, busy, disabled, feedback, close, save }: Props) {
    const { t } = window.adminI18n
    const form = useRef<HTMLFormElement>(null)
    const [initial] = useState(() => makeDraft(original))
    const [draft, setDraft] = useState(initial)
    const [submitted, setSubmitted] = useState(false)
    const symbol = useCurrencySymbol()
    const dirty = JSON.stringify(draft) !== JSON.stringify(initial)
    useUnsavedChanges(dirty || busy)

    const unit = draft.type === 1 ? symbol : '%'
    const { errors, payload } = validate(draft, original?.id)
    function submit() {
        if (disabled) return
        setSubmitted(true)
        if (payload) save(payload)
        else focusInvalidField(form.current, Object.keys(errors)[0])
    }

    function control(key: keyof Draft) {
        return {
            id: 'coupon-' + key, name: key, 'data-testid': 'coupon-' + key, className: 'ant-input',
            disabled, value: draft[key], 'aria-invalid': submitted && !!errors[key],
            'aria-describedby': submitted && errors[key] ? 'coupon-error-' + key : undefined,
            onChange: ({ target }: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
                const next = target instanceof HTMLSelectElement && target.multiple
                    ? Array.from(target.selectedOptions, item => item.value)
                    : key === 'type' ? Number(target.value) : target.value
                setDraft({ ...draft, [key]: next })
            },
        }
    }

    function error(key: keyof Draft) {
        if ((key === 'started_at' || key === 'ended_at') && draft[key].startsWith('!')) return null
        return submitted && errors[key] && <div role="alert" className="text-danger" id={'coupon-error-' + key}>
            {errors[key]}
        </div>
    }

    function field(key: keyof Draft, label: string, input: ReactNode) {
        return <div className="form-group">
            <label htmlFor={'coupon-' + key}>{t(label)}</label>
            {input}
            {error(key)}
        </div>
    }

    function restrictions(key: 'limit_plan_ids' | 'limit_period', label: string, hint: string, options: Map<string, string>) {
        // A plan may have been removed since the coupon was created. Keep its restriction until explicitly cleared.
        for (const value of draft[key]) if (!options.has(value)) options.set(value, value)
        return field(key, label, <>
            <select {...control(key)} multiple size={3} aria-description={t(hint)}>
                {Array.from(options, ([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select>
            {draft[key].length ? <button className="plan-link ant-btn-link" type="button" disabled={disabled}
                aria-label={t('重置') + ' · ' + t(label)} onClick={() => setDraft({ ...draft, [key]: [] })}>
                {t('重置')}
            </button> : <small>{t(hint)}</small>}
        </>)
    }

    return <AdminModal kind="coupon" title={t(original ? '编辑优惠券' : '新建优惠券')} submit={t('提交')}
        busy={busy} disabled={disabled} feedback={feedback} onSubmit={submit}
        onClose={() => { if (!dirty || window.confirm(message('unsaved'))) close() }}>
        <form ref={form} autoComplete="off" noValidate onSubmit={event => { event.preventDefault(); submit() }}>
            {field('name', '名称', <input {...control('name')} required dir="auto" maxLength={255}
                placeholder={t('请输入优惠券名称')} />)}
            {!draft.generate_count.trim() && field('code', '自定义优惠券码',
                <input {...control('code')} dir="auto" required={!!original} maxLength={255}
                    placeholder={t(original ? '自定义优惠券码' : '自定义优惠券码(留空随机生成)')} />)}
            {field('value', '优惠信息', <div className="ant-input-group" dir="ltr">
                <span className="ant-input-group-addon p-0">
                    <select {...control('type')} aria-label={t('类型')} dir={window.adminI18n.rtl ? 'rtl' : 'ltr'}>
                        <option value="1">{t('按金额优惠')}</option>
                        <option value="2">{t('按比例优惠')}</option>
                    </select>
                </span>
                <input {...control('value')} required placeholder={t('请输入值')}
                    inputMode={draft.type === 1 ? 'decimal' : 'numeric'} />
                {unit && <span className="ant-input-group-addon"><bdi>{unit}</bdi></span>}
            </div>)}
            <div className="form-group">
                <label htmlFor="coupon-started_at">{t('优惠券有效期')}</label>
                <div className="coupon-dates">
                    <TimeField {...control('started_at')} required value={draft.started_at}
                        onValue={value => setDraft({ ...draft, started_at: value })}
                        aria-label={tr('Start time', 'زمان شروع', '开始时间')} />
                    <TimeField {...control('ended_at')} required value={draft.ended_at}
                        onValue={value => setDraft({ ...draft, ended_at: value })}
                        aria-label={tr('End time', 'زمان پایان', '结束时间')} />
                </div>
                {error('started_at')}
                {error('ended_at')}
            </div>
            {field('limit_use', '最大使用次数', <input {...control('limit_use')} inputMode="numeric"
                placeholder={t('限制最大使用次数，用完则无法使用(为空则不限制)')} />)}
            {field('limit_use_with_user', '每个用户可使用次数',
                <input {...control('limit_use_with_user')} inputMode="numeric"
                    placeholder={t('限制每个用户可使用次数(为空则不限制)')} />)}
            {restrictions('limit_plan_ids', '指定订阅', '限制指定订阅可以使用优惠(为空则不限制)',
                new Map(plans.map(plan => [String(plan.id), plan.name])))}
            {restrictions('limit_period', '指定周期', '限制指定周期可以使用优惠(为空则不限制)',
                new Map(Object.entries(periods).map(([key, label]) => [key, t(label)])))}
            {!original && !draft.code.trim() && field('generate_count', '生成数量',
                <input {...control('generate_count')} inputMode="numeric" placeholder={t('输入数量批量生成')} />)}
        </form>
    </AdminModal>
}
