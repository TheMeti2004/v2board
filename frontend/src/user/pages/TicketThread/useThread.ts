import { useCallback, useEffect, useRef, useState } from 'react'
import { HttpError } from '../../../shared/http'
import { get, post } from '../../api'
import { t } from '../../i18n'
import { orderTime } from '../Orders/time'
import { labels } from './labels'

const pollInterval = 5000

function readThread(value: unknown, ticketId: number) {
  if (!value || typeof value !== 'object') throw Error('Invalid ticket')
  const ticket = value as Record<string, unknown>
  if (ticket.id !== ticketId || typeof ticket.subject !== 'string' ||
      (ticket.status !== 0 && ticket.status !== 1) || !Array.isArray(ticket.message)) throw Error('Invalid ticket')

  // Keep the API's display order. The server checks reply permission by highest message id.
  let latestId = 0
  let waiting = false
  const messages = ticket.message.map(item => {
    if (!item || !Number.isSafeInteger(item.id) || item.id < 1 ||
        (item.ticket_id != null && item.ticket_id !== ticketId) || typeof item.message !== 'string' ||
        typeof item.is_me !== 'boolean' || !Number.isFinite(item.created_at)) throw Error('Invalid message')
    if (item.id > latestId) {
      latestId = item.id
      waiting = item.is_me
    }
    return {
      id: item.id as number, mine: item.is_me, message: item.message,
      timestamp: new Date(item.created_at * 1000).toISOString(), date: orderTime(item.created_at, false),
    }
  })
  return { subject: ticket.subject, closed: ticket.status === 1, messages, latestId, waiting }
}

export function useThread(ticketId: number) {
  const [ticket, setTicket] = useState<ReturnType<typeof readThread>>()
  const [failure, setFailure] = useState<'missing' | 'failed'>()
  const [feedback, setFeedback] = useState('')
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [sentAfter, setSentAfter] = useState(0)
  const read = useRef<AbortController | null>(null)
  const write = useRef<AbortController | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const unconfirmed = useRef<{ after: number, message: string } | null>(null)
  const waiting = !!ticket && (ticket.waiting || (sentAfter > 0 && ticket.latestId <= sentAfter))

  const refresh = useCallback(async function refresh() {
    if (write.current || read.current) return
    if (!Number.isSafeInteger(ticketId) || ticketId < 1) {
      setFailure('missing')
      return
    }
    window.clearTimeout(timer.current)
    const controller = new AbortController()
    read.current = controller
    try {
      const data = await get<unknown>('user/ticket/fetch?id=' + ticketId, controller.signal)
      if (controller.signal.aborted) return
      const result = readThread(data, ticketId)
      const pending = unconfirmed.current
      if (pending && result.messages.some(item =>
        item.mine && item.id > pending.after && item.message.trim() === pending.message.trim())) {
        unconfirmed.current = null
        setFeedback('')
        setDraft('')
      }
      setTicket(result)
      setFailure(undefined)
      timer.current = window.setTimeout(refresh, pollInterval)
    } catch (reason) {
      if (controller.signal.aborted) return
      if (reason instanceof HttpError && reason.status === 404) {
        setTicket(undefined)
        setFailure('missing')
      } else setFailure('failed')
    } finally {
      if (read.current === controller) read.current = null
    }
  }, [ticketId])

  useEffect(() => {
    void refresh()
    return () => {
      window.clearTimeout(timer.current)
      read.current?.abort()
      read.current = null
      write.current?.abort()
      write.current = null
    }
  }, [refresh])

  function edit(value: string) {
    unconfirmed.current = null
    setFeedback('')
    setDraft(value)
  }

  async function submit() {
    if (!ticket?.latestId || ticket.closed || waiting || failure || busy || write.current) return
    // PHP's empty() rejects a lone zero as well as an empty message.
    if (!draft.trim() || draft.trim() === '0') {
      setFeedback(labels.empty)
      return
    }
    window.clearTimeout(timer.current)
    read.current?.abort()
    read.current = null
    const controller = new AbortController()
    write.current = controller
    setBusy(true)
    setFeedback('')
    try {
      const result = await post('user/ticket/reply', { id: ticketId, message: draft }, controller.signal)
      if (controller.signal.aborted) return
      if (result !== true) throw Error('Unconfirmed reply')
      setSentAfter(ticket.latestId)
      edit('')
    } catch {
      if (controller.signal.aborted) return
      unconfirmed.current = { after: ticket.latestId, message: draft }
      setFeedback(t('unknown'))
    } finally {
      // A lost response can follow a committed reply. Only repeat the read.
      if (!controller.signal.aborted) {
        write.current = null
        await refresh()
        setBusy(false)
      }
    }
  }

  return { ticket, waiting, draft, edit, busy, failure, feedback, refresh, submit }
}
