import { useId, useRef, useState, type ReactNode } from 'react'
import { showModal } from '../../shared/dialog'

export { showModal }

interface DialogProps {
    busy: boolean
    disabled: boolean
    feedback: ReactNode
    onClose: () => void
}

interface ModalProps extends DialogProps {
    kind: 'group' | 'confirm' | 'notice' | 'coupon' | 'giftcard' | 'route' | 'payment' | 'node' | 'theme'
    title: string
    children: ReactNode
    submit: string
    danger?: boolean
    onSubmit: () => void
}

export function AdminModal({ kind, title, children, feedback, submit, danger, busy, disabled, onClose, onSubmit }: ModalProps) {
    const { t } = window.adminI18n
    const titleId = useId()
    const descriptionId = useId()
    const close = () => { if (!busy) onClose() }
    return (
        <dialog ref={showModal} className="ant-modal-mask admin-modal" data-testid={`${kind}-dialog`}
            aria-labelledby={titleId} aria-describedby={kind === 'confirm' ? descriptionId : undefined} aria-busy={busy}
            onCancel={event => { event.preventDefault(); close() }}
            onClick={event => { if (event.target === event.currentTarget) close() }}>
            <div className="ant-modal">
                <div className="ant-modal-content">
                    <button className="ant-modal-close" type="button" aria-label={t('关闭')}
                        data-testid={`${kind}-close`} disabled={busy} onClick={close}>
                        <span className="ant-modal-close-x" aria-hidden="true">✕</span>
                    </button>
                    <div className="ant-modal-header">
                        <div className="ant-modal-title" id={titleId}>{title}</div>
                    </div>
                    <div className="ant-modal-body" id={descriptionId}>
                        {children}
                        {feedback}
                    </div>
                    <div className="ant-modal-footer">
                        <button className="ant-btn" type="button" disabled={busy} onClick={close} data-initial-focus={kind === 'confirm' || undefined}
                            data-testid={`${kind}-cancel`}>{t('取消')}</button>
                        <button className={danger ? 'ant-btn ant-btn-danger' : 'ant-btn ant-btn-primary'}
                            type="button" disabled={busy || disabled} onClick={onSubmit}
                            data-testid={kind === 'confirm' ? 'confirm-accept' : kind + '-save'}>
                            {busy ? t('正在加载') : submit}
                        </button>
                    </div>
                </div>
            </div>
        </dialog>
    )
}

interface GroupProps extends DialogProps {
    initialName?: string
    onSave: (name: string) => void
    onDirtyChange: (dirty: boolean) => void
}

export function GroupDialog({ initialName, onSave, onDirtyChange, ...props }: GroupProps) {
    const { t } = window.adminI18n
    const field = useRef<HTMLInputElement>(null)
    const id = useId()
    const [name, setName] = useState(initialName ?? '')
    const [invalid, setInvalid] = useState(false)

    function submit() {
        const value = name.trim()
        if (!value || value === '0') {
            setInvalid(true)
            field.current?.focus()
            return
        }
        onSave(value)
    }

    return (
        <AdminModal {...props} title={t(initialName === undefined ? '创建组' : '编辑组')}
            kind="group" submit={t('提交')} onSubmit={submit}>
            <div className="form-group">
                <label htmlFor={id}>{t('组名')}</label>
                <input className="ant-input" ref={field} id={id} name="name" data-testid="group-name"
                    placeholder={t('请输入组名')} value={name} disabled={props.busy} required
                    aria-invalid={invalid} aria-describedby={invalid ? id + '-error' : undefined}
                    onChange={event => {
                        setName(event.target.value)
                        setInvalid(false)
                        onDirtyChange(event.target.value !== (initialName ?? ''))
                    }} />
                {invalid && <div role="alert" id={id + '-error'} className="text-danger">{t('组名不能为空')}</div>}
            </div>
        </AdminModal>
    )
}
