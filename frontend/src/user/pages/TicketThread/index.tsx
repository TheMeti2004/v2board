import { useLayoutEffect, useRef } from 'react'
import { EmptyState } from '../../../shared/EmptyState'
import { rtl, t } from '../../i18n'
import { labels } from './labels'
import { useThread } from './useThread'
import './thread.css'

export function TicketThread({ ticketId }: { ticketId: number }) {
  const { ticket, waiting, draft, edit, busy, failure, feedback, refresh, submit } = useThread(ticketId)
  const log = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const placeholder = t('输入内容回复工单...')

  useLayoutEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [ticket?.messages.length])

  const error = failure && <div className="alert alert-danger mb-0" role="alert">
    {failure === 'missing' ? labels.missing : t('error')}{' '}
    {failure !== 'missing' && <button className="btn btn-link alert-link" type="button"
      data-testid="thread-retry" onClick={refresh}>{t('retry')}</button>}
  </div>
  if (!ticket) return <main className="p-4 text-center">
    {error || <div className="spinner-grow text-primary" role="status"><span className="sr-only">{t('loading')}</span></div>}
    <div><a className="btn btn-link" href="#/ticket" data-testid="thread-back">{t('我的工单')}</a></div>
  </main>

  return <main className="user-ticket-thread d-flex flex-column bg-white" data-testid="user-ticket-thread">
    <header className="block-content-full bg-gray-lighter p-3 d-flex align-items-center">
      <a className="thread-subject text-black text-truncate" href="#/ticket" tabIndex={0}
        data-testid="thread-back" title={t('返回工单列表')}>
        <i className="fa fa-arrow-left ticket-arrow" aria-hidden="true" />
        <span className="sr-only">{t('返回工单列表')} · </span><bdi className="text-truncate">{ticket.subject}</bdi>
      </a>
    </header>
    <div className="bg-white js-chat-messages block-content block-content-full text-wrap-break-word overflow-y-auto"
      role="log" tabIndex={0} aria-label={ticket.subject} ref={log}>
      {!ticket.messages.length && <EmptyState label={t('empty')} />}
      {ticket.messages.map(item => {
        const right = item.mine !== rtl
        return <div key={item.id} data-testid="thread-message" data-actor={item.mine ? 'user' : 'admin'}>
          <div className={'font-size-sm text-muted my-2 ' + (right ? 'text-right' : 'text-left')}>
            <span className="sr-only">{item.mine ? labels.you : labels.support} </span>
            <time dir="ltr" dateTime={item.timestamp}>{item.date}</time>
          </div>
          <div className={right ? 'text-right ml-4' : 'text-left mr-4'}>
            <div dir="auto" className={'thread-body d-inline-block px-3 py-2 mb-2 mw-100 rounded ' +
              (item.mine ? 'bg-gray-lighter' : 'bg-success-lighter')}>{item.message}</div>
          </div>
        </div>
      })}
    </div>
    {error}
    {ticket.closed || waiting ? <div className="bg-body-dark p-3" role="status"
      data-testid={ticket.closed ? 'thread-closed' : 'thread-waiting'}>
      {ticket.closed ? labels.closed : labels.waiting}
    </div> : ticket.messages.length > 0 && <>
      {feedback && <div className="alert alert-danger mb-0" id="thread-error" role="alert">{feedback}</div>}
      <form className="js-chat-form block-content p-2 bg-body-dark d-flex align-items-center" aria-busy={busy}
        onSubmit={event => {
          event.preventDefault()
          input.current?.focus()
          void submit()
        }}>
        <textarea className="js-chat-input bg-body-dark border-0 form-control form-control-alt"
          ref={input} name="message" data-testid="thread-reply" readOnly={busy}
          dir={draft ? 'auto' : rtl ? 'rtl' : 'ltr'} rows={Math.min(4, draft.split('\n').length)}
          aria-label={placeholder} placeholder={placeholder} aria-describedby={feedback ? 'thread-error' : undefined}
          value={draft} onChange={event => edit(event.target.value)} onKeyDown={event => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
            event.preventDefault()
            if (!busy && !event.repeat) event.currentTarget.form?.requestSubmit()
          }} />
        {!!draft && <button className="btn btn-link" type="submit" data-testid="thread-send"
          aria-label={t('发送')} title={t('发送')} disabled={busy || !!failure || !draft.trim()}>
          <i className={busy ? 'fa fa-spinner fa-spin' : 'si si-paper-plane'} aria-hidden="true" />
        </button>}
      </form>
    </>}
  </main>
}
