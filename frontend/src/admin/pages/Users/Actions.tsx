import { useEffect, useRef, useState } from 'react'
import { HttpError } from '../../../shared/http'
import { adminGet, adminPost, tr } from '../../api'
import { AdminModal } from '../../components/GroupDialog'
import type { Filter } from '../../components/Records'
import { message } from '../Plans/messages'
import { useUnsavedChanges } from '../Plans/usePlanActions'
import { FilterText, type Field } from './Filters'
import type { Account } from './accounts'

export interface Actions {
    busy: boolean
    disabled: boolean
    feedback: React.ReactNode
    onClose: () => void
    run: (task: (signal: AbortSignal) => Promise<void>) => void
}

export function useActions(close: (reload: boolean) => void): Actions {
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [locked, setLocked] = useState(false)
    const pending = useRef<AbortController | null>(null)
    useEffect(() => () => pending.current?.abort(), [])
    async function run(task: (signal: AbortSignal) => Promise<void>) {
        if (pending.current || locked) return
        const controller = new AbortController()
        pending.current = controller
        setBusy(true)
        setError('')
        try {
            await task(controller.signal)
            if (!controller.signal.aborted) close(true)
        } catch (reason) {
            if (controller.signal.aborted) return
            const detail = reason instanceof HttpError ? (reason.code === 'email_invalid' ? '邮箱格式不正确' : reason.serverMessage) : ''
            if (['邮箱已被使用', '邮箱已存在于系统中', '邮箱格式不正确', '订阅计划不存在'].includes(detail)) {
                setError(window.adminI18n.t(detail))
            } else if (reason instanceof HttpError && reason.status === 422) {
                setError(message('invalid'))
            } else {
                setLocked(true)
                const stale = reason instanceof Changed || (reason instanceof HttpError &&
                    reason.status === 409 && reason.code === 'admin_refresh_selection')
                setError(stale ? changedText() : message('unknown'))
            }
        } finally {
            if (!controller.signal.aborted) setBusy(false)
            pending.current = null
        }
    }
    return {
        run, busy, disabled: busy || locked, onClose: () => {
            if (pending.current) return
            setLocked(false)
            setError('')
            close(locked)
        },
        feedback: error && <div role="alert" className="ant-alert ant-alert-error">{error}</div>,
    }
}

class Changed extends Error {}
function changedText() {
    return tr('Details changed or expired. Close and review again.', 'اطلاعات تغییر کرده یا منقضی شده است. ببندید و دوباره بررسی کنید.', '信息已更改或过期，请关闭并重新核对。')
}

export async function write(path: string, payload: object, signal: AbortSignal) {
    if (await adminPost('user/' + path, payload, signal) !== true) throw new Error()
}

export async function verify(user: Account, signal: AbortSignal) {
    const current = await adminGet<Account>('user/getUserInfoById', { id: user.id }, signal)
    if (current.id !== user.id || current.email !== user.email || current.updated_at !== user.updated_at ||
        current.banned !== user.banned || current.balance !== user.balance || current.commission_balance !== user.commission_balance ||
        current.invite_user_id !== user.invite_user_id || current.is_admin !== user.is_admin || current.is_staff !== user.is_staff)
        throw new Changed()
}

function removalWarning() {
    return tr('This permanently deletes accounts, orders, tickets, messages and invite codes, and clears referral links.',
        'حساب‌ها، سفارش‌ها، تیکت‌ها، پیام‌ها و کدهای دعوت برای همیشه حذف می‌شوند و روابط دعوت پاک می‌شوند.',
        '此操作将永久删除账号、订单、工单、消息和邀请码，并清除邀请关系。')
}

export function ConfirmUser({ action, user, actions }: { action: 'delUser' | 'resetSecret', user: Account, actions: Actions }) {
    const { t } = window.adminI18n
    const remove = action === 'delUser'
    return <AdminModal {...actions} kind="confirm" title={t(remove ? '删除用户' : '重置安全信息')} danger submit={t('确定')}
        onSubmit={() => actions.run(async signal => {
            await verify(user, signal)
            await write(action, { id: user.id }, signal)
        })}>
        <strong><bdi>{user.email}</bdi></strong>
        <p>{remove ? removalWarning() : t(' 重置UUID及订阅URL')}</p>
    </AdminModal>
}

export const bulkLabels = { sendMail: ' 发送邮件', ban: ' 批量封禁', allDel: ' 批量删除' }
export type BulkAction = keyof typeof bulkLabels
interface BulkProps {
    action: BulkAction
    filter: Filter[]
    fields: Field[]
    total: number
    actions: Actions
}

interface Preview { total: number, scope: string }
const previewLifetime = 120000

export function Bulk({ action, filter, fields, total, actions }: BulkProps) {
    const { t } = window.adminI18n
    const [preview, setPreview] = useState<(Preview & { expires: number }) | null>(null)
    const [unavailable, setUnavailable] = useState(false)
    const [subject, setSubject] = useState('')
    const [content, setContent] = useState('')
    const mail = action === 'sendMail'
    useUnsavedChanges(!!(subject || content))
    useEffect(() => {
        const controller = new AbortController()
        const expires = Date.now() + previewLifetime
        const timer = window.setTimeout(() => setUnavailable(true), previewLifetime)
        adminPost<Preview>('user/previewScope', { filter, action }, controller.signal).then(result => {
            if (controller.signal.aborted) return
            if (result.total !== total || !result.scope || total <= 0) setUnavailable(true)
            else setPreview({ ...result, expires })
        }).catch(() => { if (!controller.signal.aborted) setUnavailable(true) })
        return () => { clearTimeout(timer); controller.abort() }
    }, [action, filter, total])

    const disabled = actions.disabled || !preview || unavailable || (mail && !(subject.trim() && content.trim()))
    function submit() {
        if (disabled || !preview) return
        if (Date.now() >= preview.expires) return setUnavailable(true)
        setUnavailable(true)
        actions.run(signal => write('bulk/' + action, {
            filter, total, scope: preview.scope, ...(mail && { subject, content }),
        }, signal))
    }
    return <AdminModal {...actions} disabled={disabled} kind="confirm" danger={!mail}
        title={t(bulkLabels[action])} submit={t('确定')} onSubmit={submit}>
        <strong>{tr('Users across all pages', 'کاربران در همهٔ صفحه‌ها', '所有分页中的用户数')} · {total}</strong>
        <FilterText fields={fields} filters={filter} />
        {action === 'allDel' && <p>{removalWarning()}</p>}
        {action === 'ban' && <p>{t('确定要进行封禁吗？')}</p>}
        {mail && <fieldset disabled={actions.disabled}>
            <label htmlFor="mail-subject">{tr('Subject','موضوع','主题')}</label>
            <input id="mail-subject" className="ant-input mb-3" required placeholder={t('请输入邮件主题')}
                value={subject} onChange={event => setSubject(event.target.value)} />
            <label htmlFor="mail-content">{t('发送内容')}</label>
            <textarea id="mail-content" className="ant-input" rows={12} required placeholder={t('请输入邮件内容')}
                value={content} onChange={event => setContent(event.target.value)} />
        </fieldset>}
        {unavailable && !actions.busy && !actions.feedback && <div role="alert">{changedText()}</div>}
        {!preview && !unavailable && <div role="status">{t('正在加载')}</div>}
    </AdminModal>
}
