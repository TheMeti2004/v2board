import { useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { AdminModal, GroupDialog, showModal } from '../../components/GroupDialog'
import { previewLabels } from '../../locales/preview'
import { priceColumns, priceKeys, type Plan } from './planApi'
import { makeDraft, validateDraft, type PlanDraft } from './planFormModel'
import { useUnsavedChanges, type usePlanActions } from './usePlanActions'

interface Props {
    plan?: Plan
    actions: ReturnType<typeof usePlanActions>
    feedback: ReactNode
    onCancel: () => void
    onSaved: () => void
}

type Field = Exclude<keyof PlanDraft, 'force_update'>
type FieldOptions = {
    unit?: string
    placeholder?: string
    required?: boolean
    options?: ReactNode
    action?: ReactNode
}

const resetMethods = ['每月1号', '按月重置', '不重置', '每年1月1日', '按年重置']

export function PlanDrawer({ plan, actions, feedback, onCancel, onSaved }: Props) {
    const { t } = window.adminI18n
    const labels = previewLabels()
    const { data, busy, needsRefresh, save, createGroup, clearError } = actions
    const [initial] = useState(() => makeDraft(plan))
    const [draft, setDraft] = useState(initial)
    const [errors, setErrors] = useState<Partial<Record<keyof PlanDraft, string>>>({})
    const [modal, setModal] = useState<'group' | 'confirm' | null>(null)
    const [groupDirty, setGroupDirty] = useState(false)
    const form = useRef<HTMLFormElement>(null)
    const dirty = Object.keys(initial).some(key => initial[key as keyof PlanDraft] !== draft[key as keyof PlanDraft])
    useUnsavedChanges(dirty || groupDirty || busy)

    function change(key: Field, value: string) {
        setDraft(current => ({ ...current, [key]: value }))
        if (errors[key]) setErrors(current => ({ ...current, [key]: undefined }))
    }

    function closeModal() {
        clearError()
        if (modal === 'confirm') setDraft(current => ({ ...current, force_update: false }))
        setGroupDirty(false)
        setModal(null)
    }

    async function addGroup(name: string) {
        const id = await createGroup(name)
        if (id !== null) {
            change('group_id', String(id))
            closeModal()
        }
    }

    async function submit(confirmed: boolean) {
        if (busy || needsRefresh) return
        clearError()
        const result = validateDraft(draft, data, plan)
        if (result.errors) {
            setModal(null)
            setErrors(result.errors)
            requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
            return
        }
        setErrors({})
        if (result.payload.force_update && !confirmed) {
            setModal('confirm')
            return
        }
        if (await save(result.payload)) onSaved()
        else setModal(null)
    }

    function field(name: Field, label: string, { unit, placeholder, required, options, action }: FieldOptions = {}) {
        const id = 'plan-' + name
        const error = errors[name]
        const props = {
            id, name, required, disabled: busy || needsRefresh, value: draft[name],
            'aria-invalid': Boolean(error),
            'aria-describedby': error ? id + '-error' : undefined,
            onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
                change(name, event.target.value),
        }
        const input = (
            <input {...props} className="ant-input" placeholder={placeholder}
                inputMode={name === 'name' ? 'text' : name.endsWith('_price') ? 'decimal' : 'numeric'} />
        )
        return (
            <div className="form-group">
                <label htmlFor={id}>{t(label)}{unit && <span className="sr-only"> ({unit})</span>}</label>
                {action}
                {name === 'content' ? (
                    <textarea {...props} className="ant-input" rows={4} placeholder={placeholder} />
                ) : options ? (
                    <div className="ant-select d-block">
                        <select {...props} className={placeholder ? 'ant-input plan-empty' : 'ant-input'}>{options}</select>
                        {placeholder && <span className="ant-select-selection__placeholder" aria-hidden="true">{placeholder}</span>}
                        <span className="ant-select-arrow" aria-hidden="true"><i className="si si-arrow-down" /></span>
                    </div>
                ) : unit ? (
                    <span className="ant-input-group">
                        {input}
                        <span className="ant-input-group-addon" aria-hidden="true"><bdi>{unit}</bdi></span>
                    </span>
                ) : input}
                {error && <div role="alert" id={id + '-error'} className="text-danger">{error}</div>}
            </div>
        )
    }

    const groupMissing = draft.group_id !== '' && !data.groupNames.has(Number(draft.group_id))
    const close = () => { if (!busy && !modal) onCancel() }
    return (
        <>
            <div id="plan" className="ant-drawer ant-drawer-right ant-drawer-open">
                <dialog className="ant-drawer-content-wrapper" ref={showModal} data-testid="plan-drawer"
                    aria-labelledby="plan-drawer-title" aria-busy={busy}
                    onCancel={event => { event.preventDefault(); close() }}
                    onClick={event => { if (event.target === event.currentTarget) close() }}>
                    <form className="ant-drawer-content" ref={form} noValidate onSubmit={event => event.preventDefault()}>
                        <div className="plan-fields">
                            <div className="ant-drawer-header">
                                <div className="ant-drawer-title" id="plan-drawer-title">
                                    {t(plan ? '编辑订阅' : '新建订阅')}
                                </div>
                                <button type="button" className="ant-drawer-close" data-testid="plan-close"
                                    aria-label={t('关闭')} disabled={busy} onClick={close}>
                                    <span aria-hidden="true">✕</span>
                                </button>
                            </div>
                            <div className="ant-drawer-body">
                                {field('name', '套餐名称', { placeholder: t('请输入套餐名称'), required: true })}
                                {field('content', '套餐描述', { placeholder: t('请输入套餐描述，支持HTML') })}
                                <div className="ant-divider ant-divider-horizontal ant-divider-with-text-center">
                                    <span className="ant-divider-inner-text">
                                        {t('售价设置 ')}
                                        <i className="si si-info" aria-hidden="true" title={t('将金额留空则不会进行出售')} />
                                        <span className="sr-only">{t('将金额留空则不会进行出售')}</span>
                                        {(data.currency || data.symbol) && <> · <bdi>{data.currency || data.symbol}</bdi></>}
                                    </span>
                                </div>
                                <div className="ant-row">
                                    {priceKeys.slice(0, 6).map(key => (
                                        <div className="ant-col ant-col-md-4" key={key}>
                                            {field(key, key === 'half_year_price' ? '半年' : priceColumns[key])}
                                        </div>
                                    ))}
                                </div>
                                <div className="ant-row">
                                    {priceKeys.slice(6).map(key => (
                                        <div className="ant-col ant-col-md-12" key={key}>
                                            {field(key, priceColumns[key], { unit: data.symbol || data.currency })}
                                        </div>
                                    ))}
                                </div>
                                <div className="ant-divider ant-divider-horizontal" />
                                {field('transfer_enable', '套餐流量', { placeholder: t('请输入套餐流量'), unit: 'GB', required: true })}
                                {field('device_limit', '设备数限制', { placeholder: t('留空则不限制') })}
                                {field('group_id', '权限组 ', {
                                    required: true,
                                    placeholder: !draft.group_id || groupMissing ? t('请选择权限组') : undefined,
                                    action: (
                                        <button className="plan-link ant-btn-link font-weight-bold" type="button" data-testid="group-add"
                                            disabled={busy || needsRefresh} onClick={() => { clearError(); setModal('group') }}>
                                            {t('添加权限组')}
                                        </button>
                                    ),
                                    options: (
                                        <>
                                            <option value="">{t('请选择权限组')}</option>
                                            {groupMissing && <option value={draft.group_id} disabled>{t('请选择权限组')}</option>}
                                            {Array.from(data.groupNames, ([id, name]) => (
                                                <option key={id} value={id}>{name}</option>
                                            ))}
                                        </>
                                    ),
                                })}
                                {field('reset_traffic_method', '流量重置方式', {
                                    placeholder: !plan && !draft.reset_traffic_method ? t('请选择订阅重置方式') : undefined,
                                    options: (
                                        <>
                                            <option value="">{t('跟随系统设置')}</option>
                                            {resetMethods.map((label, value) => (
                                                <option key={value} value={value}>{t(label)}</option>
                                            ))}
                                        </>
                                    ),
                                })}
                                {field('capacity_limit', '最大容纳用户量', { placeholder: t('留空则不限制') })}
                                {field('speed_limit', '限速', { placeholder: t('留空则不限制'), unit: 'Mbps' })}
                            </div>
                        </div>
                        {!modal && feedback}
                        <div className="v2board-drawer-action">
                            {plan && (
                                <label className="ant-checkbox-wrapper" title={labels.subscribersWarning}>
                                    <span className={draft.force_update ? 'ant-checkbox ant-checkbox-checked' : 'ant-checkbox'}>
                                        <input name="force_update" type="checkbox" className="ant-checkbox-input"
                                            checked={draft.force_update} disabled={busy || needsRefresh}
                                            onChange={event => setDraft({ ...draft, force_update: event.target.checked })} />
                                        <span className="ant-checkbox-inner" />
                                    </span>
                                    <span>{t('强制更新到用户')}</span>
                                </label>
                            )}
                            <div className="plan-buttons">
                                <button className="ant-btn" type="button" disabled={busy}
                                    data-testid="plan-cancel" onClick={close}>{t('取消')}</button>
                                <button className="ant-btn ant-btn-primary" type="button" disabled={busy || needsRefresh}
                                    data-testid="plan-save" onClick={() => submit(false)}>
                                    {busy ? t('正在加载') : t('提交')}
                                </button>
                            </div>
                        </div>
                    </form>
                </dialog>
            </div>
            {modal === 'group' && (
                <GroupDialog busy={busy} disabled={needsRefresh} feedback={feedback}
                    onClose={closeModal} onDirtyChange={setGroupDirty} onSave={addGroup} />
            )}
            {modal === 'confirm' && plan && (
                <AdminModal kind="confirm" title={labels.subscribersTitle} submit={labels.apply}
                    feedback={feedback} busy={busy} disabled={needsRefresh} onClose={closeModal}
                    onSubmit={() => submit(true)}>
                    <strong><bdi>{plan.name}</bdi></strong>
                    <div>{labels.subscribersWarning}</div>
                </AdminModal>
            )}
        </>
    )
}
