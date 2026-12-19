import { focusInvalidField, TimeField } from '../../components/TimeField'
import { useRef, useState, type ReactNode } from 'react'
import { tr } from '../../api'
import { AdminModal } from '../../components/GroupDialog'
import { message } from '../Plans/messages'
import { useUnsavedChanges } from '../Plans/usePlanActions'
import { cardTypes, makeDraft, unit, validate, type Field, type GiftCard, type GiftCardFields } from './model'

interface Props {
    currency: string
    row?: GiftCard
    plans: Map<number, string>
    busy: boolean
    disabled: boolean
    feedback: ReactNode
    onClose: () => void
    save: (fields: GiftCardFields) => void
}

export function GiftCardEditor({ currency, row, plans, save, onClose, ...modal }: Props) {
    const { t } = window.adminI18n
    const form = useRef<HTMLFormElement>(null)
    const [initial] = useState(() => makeDraft(row))
    const [draft, setDraft] = useState(initial)
    const [submitted, setSubmitted] = useState(false)
    const { fields, errors } = validate(draft, plans, row?.id)
    const dirty = (Object.keys(initial) as Field[]).some(key => draft[key] !== initial[key])
    useUnsavedChanges(dirty || modal.busy)

    function submit() {
        if (modal.disabled) return
        setSubmitted(true)
        const first = Object.keys(errors)[0]
        if (!first) return save(fields)
        focusInvalidField(form.current, first)
    }

    function control(key: Field) {
        return {
            id: 'giftcard-' + key, name: key, 'data-testid': 'giftcard-' + key, className: 'ant-input',
            value: draft[key], 'aria-invalid': submitted && !!errors[key],
            'aria-describedby': submitted && errors[key] ? 'giftcard-error-' + key : undefined,
            onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
                const value = event.target.value
                setDraft({ ...draft, [key]: key === 'type' ? Number(value) : value })
            },
        }
    }
    function problem(key: Field) {
        if ((key === 'started_at' || key === 'ended_at') && draft[key].startsWith('!')) return null
        return submitted && errors[key] && <div role="alert" className="text-danger" id={'giftcard-error-' + key}>
            {errors[key]}
        </div>
    }
    function field(key: Field, label: string, input: ReactNode) {
        return <div className="form-group">
            <label htmlFor={'giftcard-' + key}>{t(label)}</label>
            {input}
            {problem(key)}
        </div>
    }

    const suffix = unit(draft.type, currency)
    return <AdminModal {...modal} kind="giftcard" title={t(row ? '编辑礼品卡' : '新建礼品卡')} submit={t('提交')}
        onSubmit={submit} onClose={() => { if (!dirty || window.confirm(message('unsaved'))) onClose() }}>
        <form ref={form} autoComplete="off" noValidate onSubmit={event => { event.preventDefault(); submit() }}>
            <fieldset disabled={modal.disabled}>
                {field('name', '名称', <input {...control('name')} dir="auto" required maxLength={255}
                    placeholder={t('请输入礼品卡名称')} />)}
                {!draft.generate_count.trim() && field('code', '自定义礼品卡卡密',
                    <input {...control('code')} dir="ltr" maxLength={255} required={!!row}
                        placeholder={t(row ? '卡密' : '自定义礼品卡卡密(留空随机生成)')} />)}
                {field('type', '礼品卡类型', <>
                    <div className="ant-input-group" dir="ltr">
                        <span className="ant-input-group-addon p-0">
                            <select {...control('type')} dir={window.adminI18n.rtl ? 'rtl' : 'ltr'}>
                                {Object.entries(cardTypes).map(([id, type]) =>
                                    <option value={id} key={id}>{t(type.action)}</option>)}
                            </select>
                        </span>
                        <input {...control('value')} value={draft.type === 4 ? 0 : draft.value}
                            required={draft.type !== 4} disabled={draft.type === 4}
                            inputMode={draft.type === 1 ? 'decimal' : 'numeric'}
                            aria-label={t('数值') + ' ' + suffix}
                            placeholder={t(draft.type === 5 ? '一次性套餐输入0' : '请输入值')} />
                        {suffix && <span className="ant-input-group-addon">{suffix}</span>}
                    </div>
                    {problem('value')}
                </>)}
                {draft.type === 5 && field('plan_id', '指定订阅', <select {...control('plan_id')} required>
                    <option value="">{t(plans.size ? '指定订阅' : '暂无数据')}</option>
                    {Array.from(plans, ([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>)}
                {field('started_at', '礼品卡有效期', <>
                    <div className="giftcard-range">
                        <TimeField {...control('started_at')} required value={draft.started_at}
                            onValue={value => setDraft({ ...draft, started_at: value })}
                            aria-label={tr('Start time', 'زمان شروع', '开始时间')} />
                        <TimeField {...control('ended_at')} required value={draft.ended_at}
                            onValue={value => setDraft({ ...draft, ended_at: value })}
                            aria-label={tr('End time', 'زمان پایان', '结束时间')} />
                    </div>
                    {problem('ended_at')}
                </>)}
                {field('limit_use', '最大使用次数', <input {...control('limit_use')} inputMode="numeric"
                    placeholder={t('限制最大使用次数，用完则无法使用(为空则不限制)')} />)}
                {!row && !draft.code.trim() && field('generate_count', '生成数量',
                    <input {...control('generate_count')} inputMode="numeric" placeholder={t('输入数量批量生成')} />)}
            </fieldset>
        </form>
    </AdminModal>
}
