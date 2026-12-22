import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { dialogTrigger, showModal } from '../../../shared/dialog'
import { EmptyState } from '../../../shared/EmptyState'
import { post } from '../../api'
import { rtl, t } from '../../i18n'
import { useSection } from '../../useSection'
import { integer } from '../OrderDetail/model'
import { orderTime } from '../Orders/time'
import { policyError } from './messages'
import './tickets.css'

const priorities = ['低', '中', '高']
const emptyDraft = { subject: '', level: '', message: '' }
const modalWidth = { create: 520, close: 416 }

function readTickets(value: unknown) {
  if (!Array.isArray(value)) throw Error('Invalid ticket list')
  const seen = new Set<number>()
  return value.map(row => {
    const id = integer(row?.id)
    const priority = priorities[integer(row.level)]
    const status = integer(row.status)
    const reply = integer(row.reply_status)
    if (id <= 0 || seen.has(id) || !priority || typeof row.subject !== 'string' || !row.subject.trim() ||
        ![0, 1].includes(status) || ![0, 1].includes(reply)) throw Error('Invalid ticket')
    seen.add(id)
    return {
      id, subject: row.subject, priority: t(priority), closed: status === 1,
      badge: status ? 'success' : reply ? 'processing' : 'error',
      state: t(status ? '已关闭' : reply ? '已答复' : '待处理'),
      created: orderTime(integer(row.created_at), false), updated: orderTime(integer(row.updated_at), false),
    }
  })
}

type Ticket = ReturnType<typeof readTickets>[number]
type Action = 'new' | Ticket

export function Tickets() {
  const { data, failed, reload } = useSection('user/ticket/fetch', readTickets)
  const [action, setAction] = useState<Action>()
  const [draft, setDraft] = useState(emptyDraft)
  const [validate, setValidate] = useState(false)
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState('')
  const [review, setReview] = useState<{ id?: number, unknown: boolean }>()
  const pending = useRef<AbortController | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const subject = useRef<HTMLInputElement>(null)
  const refusalAlert = useRef<HTMLDivElement>(null)
  const retry = useRef<HTMLButtonElement>(null)
  const create = useRef<HTMLButtonElement>(null)
  const view = useRef<HTMLAnchorElement>(null)
  const loading = !data && !failed
  const locked = busy || !!refusal
  const invalid = {
    subject: !draft.subject.trim(), level: !/^[012]$/.test(draft.level), message: !draft.message.trim(),
  }

  useEffect(() => () => pending.current?.abort(), [])
  useLayoutEffect(() => {
    const element = dialog.current
    if (!element) return
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const cleanup = showModal(element)
    if (action === 'new') subject.current?.focus()
    else element.querySelector<HTMLButtonElement>('.ant-modal-footer button')?.focus()
    return cleanup
  }, [action])
  useLayoutEffect(() => {
    if (review && !loading) (retry.current ?? view.current ?? create.current)?.focus()
  }, [review, loading])
  useLayoutEffect(() => {
    if (refusal) refusalAlert.current?.focus()
  }, [refusal])

  function fieldProps(key: keyof typeof invalid) {
    const showError = validate && invalid[key]
    return {
      className: showError ? 'ant-input border-danger' : 'ant-input',
      'aria-invalid': showError,
      'aria-describedby': showError ? 'ticket-required' : undefined,
    }
  }

  function dismiss() {
    if (pending.current) return
    dialog.current?.close()
    opener.current?.focus()
    setAction(undefined)
    setValidate(false)
    setRefusal('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!action || !data || pending.current || locked || review?.unknown) return
    if (action === 'new') {
      if (invalid.subject || invalid.level || invalid.message) {
        setValidate(true)
        const field = invalid.subject ? 'subject' : invalid.level ? 'level' : 'body'
        event.currentTarget.querySelector<HTMLElement>('#ticket-' + field)?.focus()
        return
      }
    } else if (action.closed || !data.includes(action)) return

    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    let acknowledged = false
    try {
      const result = action === 'new'
        ? await post('user/ticket/save', {
          subject: draft.subject.trim(), level: Number(draft.level), message: draft.message.trim(),
        }, controller.signal)
        : await post('user/ticket/close', { id: action.id }, controller.signal)
      acknowledged = result === true
    } catch (error) {
      const message = action === 'new' && policyError(error)
      if (message && !controller.signal.aborted) {
        setRefusal(message)
        return
      }
    } finally {
      pending.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
    if (controller.signal.aborted) return
    // Saving may commit before notification fails. Reconcile with reads only.
    if (action === 'new' && acknowledged) setDraft(emptyDraft)
    setReview({ id: action === 'new' ? undefined : action.id, unknown: !acknowledged })
    dismiss()
    reload()
  }

  function recheck() {
    setReview({ id: review?.id, unknown: false })
    reload()
  }

  return <div className="content content-full user-tickets" data-testid={data ? 'user-tickets' : undefined}>
    <div className={'block block-rounded js-appear-enabled' + (loading ? ' block-mode-loading' : '')} aria-busy={loading}>
      <div className="block-header block-header-default">
        <h3 className="block-title" id="ticket-history">{t('工单历史')}</h3>
        <div className="block-options">
          <button type="button" className="btn btn-primary btn-sm btn-rounded px-3" aria-haspopup="dialog"
            disabled={!data || busy || review?.unknown} ref={create} onClick={dialogTrigger(() => setAction('new'))} data-testid="ticket-new">
            {t('新的工单')}
          </button>
        </div>
      </div>
      <div className="block-content p-0">
        {(failed || review?.unknown) && <div role="alert" className="alert alert-warning mb-0">
          {review?.unknown ? t('unknown') : t('error')}{' '}
          <button type="button" className="btn btn-link alert-link" ref={retry} onClick={recheck} disabled={loading}
            data-testid="ticket-recheck">{t('retry')}</button>
        </div>}
        {!failed && <div className="ant-table v2-ticket-list">
          <div className="ant-table-scroll">
            <div className="ant-table-body overflow-auto" role="region" aria-labelledby="ticket-history" tabIndex={loading ? -1 : 0}>
              <table aria-labelledby="ticket-history">
                <thead className="ant-table-thead">
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">{t('主题')}</th>
                    <th scope="col">{t('工单级别')}</th>
                    <th scope="col">{t('工单状态')}</th>
                    <th scope="col">{t('创建时间')}</th>
                    <th scope="col">{t('最后回复')}</th>
                    <th scope="col">{t('操作')}</th>
                  </tr>
                </thead>
                <tbody className="ant-table-tbody">
                  {data?.map(row => <tr key={row.id} className="ant-table-row bg-white">
                    <td><bdi dir="ltr">{row.id}</bdi></td>
                    <td><bdi>{row.subject}</bdi></td>
                    <td>{row.priority}</td>
                    <td>
                      <span className={'ant-badge ant-badge-status ' + (rtl ? 'ml-2' : 'mr-2')} aria-hidden="true">
                        <span className={'ant-badge-status-dot ant-badge-status-' + row.badge} />
                      </span>
                      {row.state}
                    </td>
                    <td><bdi dir="ltr">{row.created}</bdi></td>
                    <td><bdi dir="ltr">{row.updated}</bdi></td>
                    <td>
                      <a href={'#/ticket/' + row.id} ref={review?.id === row.id ? view : undefined} data-testid="ticket-view">
                        {t('查看')}<span className="sr-only"> <bdi dir="ltr">#{row.id}</bdi></span>
                      </a>
                      <span className="ant-divider ant-divider-vertical" aria-hidden="true" />
                      <button type="button" className="btn-link p-0 border-0 bg-transparent" aria-haspopup="dialog"
                        disabled={row.closed || busy || review?.unknown} onClick={dialogTrigger(() => setAction(row))} data-testid="ticket-close">
                        {t('关闭')}<span className="sr-only"> <bdi dir="ltr">#{row.id}</bdi></span>
                      </button>
                    </td>
                  </tr>)}
                </tbody>
              </table>
            </div>
          </div>
          {loading && <span className="sr-only" role="status">{t('loading')}</span>}
          {data?.length === 0 && <EmptyState label={t('empty')} />}
        </div>}
      </div>
    </div>
    {action && <dialog ref={dialog} className="ant-modal-wrap ant-modal-mask w-100 mw-100 mh-100 border-0 p-0 m-0"
      aria-labelledby="ticket-title" aria-busy={busy} aria-describedby={action !== 'new' ? 'ticket-description' : undefined}
      onCancel={event => { event.preventDefault(); dismiss() }}
      onClick={event => { if (event.currentTarget === event.target) dismiss() }}>
      <form className="ant-modal" style={{ width: action === 'new' ? modalWidth.create : modalWidth.close }}
        onSubmit={submit} method="dialog" noValidate>
        <div className="ant-modal-content">
          <button type="button" className="ant-modal-close" onClick={dismiss} disabled={busy} aria-label={t('关闭')}>
            <span className="ant-modal-close-x"><i className="fa fa-times" aria-hidden="true" /></span>
          </button>
          <div className="ant-modal-header">
            <div id="ticket-title" className="ant-modal-title">{action === 'new' ? t('新的工单') : t('确定关闭此工单吗？')}</div>
          </div>
          <div className="ant-modal-body">
            {action === 'new' ? <>
              <div className="form-group">
                <label htmlFor="ticket-subject">{t('主题')}</label>
                <input id="ticket-subject" data-testid="ticket-subject" {...fieldProps('subject')} ref={subject} dir="auto"
                  placeholder={t('请输入工单主题')} value={draft.subject} required maxLength={255} readOnly={locked}
                  onChange={event => setDraft({ ...draft, subject: event.target.value })} />
              </div>
              <div className="form-group">
                <label htmlFor="ticket-level">{t('工单等级')}</label>
                <select id="ticket-level" data-testid="ticket-level" {...fieldProps('level')} value={draft.level} required disabled={locked}
                  onChange={event => setDraft({ ...draft, level: event.target.value })}>
                  <option value="" disabled>{t('请选择工单等级')}</option>
                  {priorities.map((key, index) => <option value={index} key={key}>{t(key)}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label htmlFor="ticket-body">{t('消息')}</label>
                <textarea id="ticket-body" data-testid="ticket-body" {...fieldProps('message')} rows={5} dir="auto"
                  placeholder={t('请描述你遇到的问题')} value={draft.message} required readOnly={locked}
                  onChange={event => setDraft({ ...draft, message: event.target.value })} />
              </div>
              {validate && Object.values(invalid).some(Boolean) &&
                <div role="alert" id="ticket-required" className="text-danger">{t('required')}</div>}
              {refusal && <div role="alert" className="alert alert-danger mb-0" tabIndex={-1} ref={refusalAlert}>{refusal}</div>}
            </> : <div id="ticket-description"><bdi dir="ltr">#{action.id}</bdi> <bdi>{action.subject}</bdi></div>}
          </div>
          <div className="ant-modal-footer">
            <button type="button" className="ant-btn" onClick={dismiss} disabled={busy} data-testid="ticket-cancel">{t('取消')}</button>
            <button type="submit" className="ant-btn ant-btn-primary" data-testid={action === 'new' ? 'ticket-submit' : 'ticket-close-confirm'}
              disabled={locked}>
              {busy ? <span className="spinner-border spinner-border-sm" role="status" aria-label={t('loading')} />
                : action === 'new' ? t('确认') : t('关闭')}
            </button>
          </div>
        </div>
      </form>
    </dialog>}
  </div>
}
