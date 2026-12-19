import { useState } from 'react'
import { clock } from '../../../shared/time'
import { TimeField } from '../../components/TimeField'
import { Drawer, type Filter } from '../../components/Records'

export interface Field {
    key: string
    title: string
    conditions: string[]
    type?: 'date' | 'number'
    options?: { value: string, label: string }[]
}

export function localDate(seconds: number) {
    return clock.wall(seconds)
}

export function validFilter(item: Filter, fields: Field[]) {
    const field = fields.find(entry => entry.key === item.key)
    if (!field?.conditions.includes(item.condition) || !item.value.trim()) return false
    if (field.options) return field.options.some(option => option.value === item.value)
    if (field.type === 'number') return Number.isFinite(Number(item.value))
    if (field.type === 'date') return !!localDate(Number(item.value))
    return true
}

export function FilterText({ fields, filters }: { fields: Field[], filters: Filter[] }) {
    const { t } = window.adminI18n
    return <ul className="mb-2 text-break">
        {filters.map(({ key, condition, value }, i) => {
            const field = fields.find(entry => entry.key === key)
            const label = field?.options?.find(option => option.value === value)?.label
            const display = field?.type === 'date' ? clock.format(Number(value)) || localDate(Number(value)).replace('T', ' ') : value
            return <li key={i}>{field?.title ?? key} <bdi>{t(condition)}</bdi> <bdi>{label ?? display}</bdi></li>
        })}
    </ul>
}

interface Props {
    fields: Field[]
    applied: Filter[]
    onClose: () => void
    onDirty?: () => void
    onApply: (filters: Filter[]) => void
}

export function FilterDrawer({ fields, applied, onClose, onApply, onDirty }: Props) {
    const { t } = window.adminI18n
    const [draft, setDraft] = useState(applied)
    const [validate, setValidate] = useState(false)
    function blank(field: Field): Filter {
        return { key: field.key, condition: field.conditions[0]!, value: '' }
    }
    function change(next: Filter[]) {
        onDirty?.()
        setDraft(next)
    }
    function submit() {
        if (!draft.length) return
        if (!draft.every(item => validFilter(item, fields))) {
            setValidate(true)
            requestAnimationFrame(() => document.querySelector<HTMLElement>('#record-filters [aria-invalid=true]')?.focus())
            return
        }
        onApply(draft.map(item => ({ ...item, value: item.value.trim() })))
    }
    return <Drawer title={t('过滤器')} onClose={onClose} footer={<>
        <button type="button" className="ant-btn ant-btn-danger" disabled={!draft.length && !applied.length}
            onClick={() => onApply([])}>{t('重置')}</button>
        <button type="button" className="ant-btn" onClick={onClose}>{t('取消')}</button>
        <button type="submit" form="record-filters" className="ant-btn ant-btn-primary" disabled={!draft.length}>{t('检索')}</button>
    </>}>
        <form id="record-filters" onSubmit={event => { event.preventDefault(); submit() }}>
            {draft.map((item, index) => {
                const field = fields.find(entry => entry.key === item.key) ?? fields[0]!
                const id = 'filter-' + index
                const invalid = validate && !validFilter(item, fields)
                const update = (patch: Partial<Filter>) => change(draft.map((entry, i) => i === index ? { ...item, ...patch } : entry))
                const props = { className: 'ant-input', id: id + '-value', 'aria-invalid': invalid, 'aria-describedby': invalid ? id + '-error' : undefined }
                function today() {
                    const [start, end] = clock.dayBounds(Date.now() / 1000)
                    change([...draft.slice(0, index),
                        { ...item, condition: '>=', value: String(start) },
                        { ...item, condition: '<', value: String(end) },
                        ...draft.slice(index + 1)])
                }
                return <fieldset key={index}>
                    <div className="ant-divider ant-divider-horizontal ant-divider-with-text">
                        <span className="ant-divider-inner-text">{t('条件')} {index + 1}
                            <button type="button" className="ant-btn ant-btn-link text-danger" aria-label={t('删除') + ' ' + (index + 1)}
                                onClick={() => change(draft.filter((_, i) => i !== index))}>
                                <i className="si si-trash" aria-hidden="true" />
                            </button>
                        </span>
                    </div>
                    <div className="form-group">
                        <label htmlFor={id + '-key'}>{t('字段名')}</label>
                        <select id={id + '-key'} className="ant-input" value={item.key}
                            onChange={event => update(blank(fields[event.target.selectedIndex]!))}>
                            {fields.map(option => <option key={option.key} value={option.key}>{option.title}</option>)}
                        </select>
                    </div>
                    <div className="form-group">
                        <label htmlFor={id + '-condition'}>{t('条件')}</label>
                        <select id={id + '-condition'} className="ant-input" value={item.condition}
                            onChange={event => update({ condition: event.target.value })}>
                            {field.conditions.map(value => <option key={value} value={value}>{t(value)}</option>)}
                        </select>
                    </div>
                    <div className="form-group">
                        <label htmlFor={props.id}>{t('欲检索内容')}</label>
                        {field.options ? (
                            <select {...props} value={item.value} onChange={event => update({ value: event.target.value })}>
                                <option value="">{t('请选择值')}</option>
                                {field.options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                            </select>
                        ) : field.type === 'date' ? (
                            <TimeField {...props} key={field.key} value={item.value} onValue={value => update({ value })} />
                        ) : (
                            <input {...props} type={field.type ?? 'text'} step="any" value={item.value} placeholder={t('值')}
                                onChange={event => update({ value: event.target.value })} />
                        )}
                        {field.type === 'date' && !item.value && clock.current() &&
                            <button type="button" className="ant-btn ant-btn-link" onClick={today}>{t('今天')}</button>}
                        {invalid && !(field.type === 'date' && item.value.startsWith('!')) &&
                            <div role="alert" className="text-danger" id={id + '-error'}>{t('欲检索内容不能为空')}</div>}
                    </div>
                </fieldset>
            })}
            <button type="button" className="ant-btn ant-btn-primary w-100" onClick={() => change([...draft, blank(fields[0]!)])}>
                <i className="si si-plus" aria-hidden="true" />{t(' 添加条件')}
            </button>
        </form>
    </Drawer>
}
