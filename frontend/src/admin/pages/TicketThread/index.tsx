import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { adminGet, tr } from '../../api'
import { dialogTrigger } from '../../../shared/dialog'
import { AdminModal } from '../../components/GroupDialog'
import { previewLabels } from '../../locales/preview'
import { ticketListHref } from '../Tickets/filters'
import { AccountForm } from '../Users/AccountForm'
import { useActions } from '../Users/Actions'
import { timestamp } from '../Orders/model'
import { Traffic } from '../Users/UsersTable'
import type { Option } from '../Users/accounts'
import { useThread } from './useThread'
import './thread.css'

export function TicketThread({ id }: { id: number }) {
    const { t } = window.adminI18n
    if (!Number.isSafeInteger(id) || id < 1) return <main className="p-4 text-center" role="alert">
        {t('工单不存在')} <a href={ticketListHref()}>{t('工单管理')}</a>
    </main>
    return <Conversation key={id} id={id} />
}

function Conversation({ id }: { id: number }) {
    const { t } = window.adminI18n
    const { ticket, draft, busy, loadError, actionError, refresh, submit, edit, clearError } = useThread(id)
    const [panel, setPanel] = useState<'account' | 'traffic' | 'close'>()
    const [plans, setPlans] = useState<Option[]>()
    const [plansFailed, setPlansFailed] = useState(false)
    const [attempt, setAttempt] = useState(0)
    const actions = useActions(() => setPanel(undefined))
    const owner = useMemo(() => ticket && { id: ticket.user_id }, [ticket?.user_id])
    const log = useRef<HTMLDivElement>(null)
    const input = useRef<HTMLTextAreaElement>(null)
    const closeLabel = tr('Close ticket', 'بستن تیکت', '关闭工单')
    const sendLabel = tr('Send reply', 'ارسال پاسخ', '发送回复')
    const retry = previewLabels().retry
    const closed = ticket?.status === 1

    useEffect(() => {
        const controller = new AbortController()
        adminGet<Option[]>('plan/fetch', {}, controller.signal).then(result => {
            if (!Array.isArray(result)) throw new Error()
            if (!controller.signal.aborted) setPlans(result)
        }).catch(() => { if (!controller.signal.aborted) setPlansFailed(true) })
        return () => controller.abort()
    }, [attempt])

    useLayoutEffect(() => {
        if (log.current) log.current.scrollTop = log.current.scrollHeight
    }, [ticket?.message.length])

    const failure = loadError && <div role="alert" className="ant-alert ant-alert-error">
        {loadError} <button type="button" className="ant-btn" onClick={refresh}>{retry}</button>
    </div>
    if (!ticket || !owner) return <main className="p-4 text-center">
        {failure || <div role="status">{t('正在加载')}</div>}
        <a href={ticketListHref()}>{t('工单管理')}</a>
    </main>

    function icon(testId: string, label: string, symbol: string, click: () => void, disabled = false) {
        return <button type="button" className="btn border-0 p-0" data-testid={testId}
            title={label} aria-label={label} disabled={disabled} onClick={dialogTrigger(click)}>
            <i aria-hidden="true" className={'si si-' + symbol} />
        </button>
    }

    return <main className="ticket-thread d-flex flex-column bg-white" data-testid="ticket-thread">
        <header className="block-content-full bg-gray-lighter p-3 d-flex align-items-center">
            <a className="ticket-subject text-black text-truncate" href={ticketListHref()} tabIndex={0}
                title={t('返回工单列表')} data-testid="ticket-back">
                <i className="fa fa-arrow-left ticket-arrow" aria-hidden="true" />
                <span className="sr-only">{t('返回工单列表')} · </span><bdi className="text-truncate">{ticket.subject}</bdi>
            </a>
            {!closed && icon('ticket-close', closeLabel, 'check', () => { clearError(); setPanel('close') }, busy || !!loadError)}
            {icon('ticket-user', t('用户管理'), 'user', () => setPanel('account'), !plans)}
            <span className="ant-divider ant-divider-vertical" aria-hidden="true" />
            {icon('ticket-traffic', t('TA的流量记录'), 'docs', () => setPanel('traffic'))}
        </header>
        {plansFailed && <div role="alert" className="ant-alert ant-alert-error">
            {t('用户管理')} · {t('请求失败')} <button className="ant-btn" type="button"
                onClick={() => { setPlansFailed(false); setAttempt(attempt + 1) }}>{retry}</button>
        </div>}
        <div className="bg-white js-chat-messages block-content block-content-full text-wrap-break-word overflow-y-auto"
            role="log" tabIndex={0} aria-label={ticket.subject} ref={log}>
            {!ticket.message.length && <div className="text-center text-muted">{t('暂无数据')}</div>}
            {ticket.message.map(item => {
                const date = new Date(item.created_at * 1000).toISOString()
                return <div key={item.id} data-testid="ticket-message" data-actor={item.is_me ? 'admin' : 'user'}>
                    <div className={'font-size-sm text-muted my-2 ' + (item.is_me ? 'text-right' : 'text-left')}>
                        <span className="sr-only">{item.is_me ? t('管理员') : tr('User', 'کاربر', '用户')} </span>
                        <time dir="ltr" dateTime={date}>{timestamp(item.created_at)}</time>
                    </div>
                    <div className={item.is_me ? 'text-right ml-4' : 'text-left mr-4'}>
                        <div dir="auto" className={'ticket-body d-inline-block px-3 py-2 mb-2 mw-100 rounded ' +
                            (item.is_me ? 'bg-gray-lighter' : 'bg-success-lighter')}>{item.message}</div>
                    </div>
                </div>
            })}
        </div>
        {failure}
        {actionError && panel !== 'close' && <div role="alert" className="ant-alert ant-alert-error">{actionError}</div>}
        {closed && <div className="px-3 py-1 bg-gray-lighter" role="status">
            {tr('Closed. Replying will reopen this ticket.', 'تیکت بسته است. با ارسال پاسخ دوباره باز می‌شود.', '工单已关闭，回复后将重新打开。')}
        </div>}
        <form className="js-chat-form block-content p-2 bg-body-dark d-flex align-items-center" aria-busy={busy}
            onSubmit={event => {
                event.preventDefault()
                input.current?.focus()
                void submit('reply')
            }}>
            <textarea className="js-chat-input bg-body-dark border-0 form-control form-control-alt"
                ref={input} name="message" data-testid="ticket-reply"
                dir={draft ? 'auto' : window.adminI18n.rtl ? 'rtl' : 'ltr'} readOnly={busy}
                value={draft} rows={Math.min(4, draft.split('\n').length)} aria-label={t('输入内容回复工单...')}
                placeholder={t('输入内容回复工单...')} onChange={event => edit(event.target.value)}
                onKeyDown={event => {
                    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
                    event.preventDefault()
                    if (!busy && !event.repeat) event.currentTarget.form?.requestSubmit()
                }} />
            {!!draft && <button className="btn btn-link" type="submit" data-testid="ticket-send"
                title={sendLabel} aria-label={sendLabel} disabled={busy || !!loadError || !draft.trim()}>
                <i className={busy ? 'fa fa-spinner fa-spin' : 'si si-paper-plane'} aria-hidden="true" />
            </button>}
        </form>
        {panel === 'account' && plans && <AccountForm user={owner} plans={plans} actions={actions} />}
        {panel === 'traffic' && <Traffic id={owner.id} close={() => setPanel(undefined)} />}
        {panel === 'close' && <AdminModal kind="confirm" title={t('确定关闭此工单吗？')}
            submit={t('关闭')} danger
            busy={busy} disabled={closed || !!loadError} feedback={actionError && <div role="alert">{actionError}</div>}
            onClose={() => { clearError(); setPanel(undefined) }}
            onSubmit={async () => { if (await submit('close')) setPanel(undefined) }}>
            <bdi dir="ltr">#{id}</bdi> · <bdi className="text-wrap-break-word">{ticket.subject}</bdi>
        </AdminModal>}
    </main>
}
