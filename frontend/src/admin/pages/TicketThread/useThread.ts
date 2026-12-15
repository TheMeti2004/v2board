import { useCallback, useEffect, useRef, useState } from 'react'
import { HttpError } from '../../../shared/http'
import { adminGet, adminPost, tr } from '../../api'
import { useUnsavedChanges } from '../Plans/usePlanActions'

interface Message {
    id: number
    ticket_id?: number
    created_at: number
    is_me: boolean
    message: string
}

interface Ticket {
    id: number
    user_id: number
    subject: string
    status: number
    message: Message[]
}

async function fetchTicket(id: number, signal: AbortSignal) {
    const ticket = await adminGet<Ticket>('ticket/fetch', { id }, signal)
    if (ticket?.id !== id || !Number.isSafeInteger(ticket.user_id) || ticket.user_id <= 0 ||
        typeof ticket.subject !== 'string' || !Array.isArray(ticket.message) ||
        ticket.message.some(item => !item || (item.ticket_id != null && item.ticket_id !== id) ||
            typeof item.message !== 'string' || typeof item.is_me !== 'boolean')) throw new HttpError(502)
    return ticket
}

export function useThread(id: number) {
    const { t } = window.adminI18n
    const [ticket, setTicket] = useState<Ticket>()
    const [draft, setDraft] = useState('')
    const [loadError, setLoadError] = useState('')
    const [actionError, setActionError] = useState('')
    const [busy, setBusy] = useState(false)
    const read = useRef<AbortController | null>(null)
    const write = useRef<AbortController | null>(null)
    const timer = useRef<number | undefined>(undefined)
    useUnsavedChanges(!!draft || busy)

    const refresh = useCallback(async function refresh() {
        if (write.current || read.current) return
        window.clearTimeout(timer.current)
        const controller = new AbortController()
        read.current = controller
        try {
            const result = await fetchTicket(id, controller.signal)
            if (controller.signal.aborted) return
            setTicket(result)
            setLoadError('')
            timer.current = window.setTimeout(refresh, 5000)
        } catch (reason) {
            if (controller.signal.aborted) return
            const missing = reason instanceof HttpError && (reason.status === 404 || reason.serverMessage === '工单不存在')
            setLoadError(t(missing ? '工单不存在' : '请求失败'))
        } finally {
            if (read.current === controller) read.current = null
        }
    }, [id, t])

    useEffect(() => {
        refresh()
        return () => {
            window.clearTimeout(timer.current)
            read.current?.abort()
            read.current = null
            write.current?.abort()
        }
    }, [refresh])

    async function submit(action: 'reply' | 'close') {
        if (write.current || busy || !ticket || loadError) return false
        const replying = action === 'reply'
        if (replying && (!draft.trim() || draft.trim() === '0')) {
            setActionError(t('消息不能为空'))
            return false
        }
        // A poll started before a write must never replace its refreshed conversation.
        window.clearTimeout(timer.current)
        read.current?.abort()
        read.current = null
        const controller = new AbortController()
        write.current = controller
        setBusy(true)
        setActionError('')
        try {
            const body = replying ? { id, message: draft } : { id }
            if (await adminPost('ticket/' + action, body, controller.signal) !== true) throw new HttpError(502)
            if (controller.signal.aborted) return false
            if (replying) setDraft('')
            setTicket({ ...ticket, status: replying ? 0 : 1 })
            return true
        } catch (error) {
            if (controller.signal.aborted) return false
            // A timeout may follow a committed reply. Re-read before enabling another send.
            setActionError(replying ? tr('Could not confirm delivery. Check the conversation before resending.',
                'ارسال پیام تأیید نشد. پیش از ارسال دوباره، گفت‌وگو را بررسی کنید.', '无法确认消息是否已送达，请先检查对话再重发。') :
                t(error instanceof HttpError && error.serverMessage === '工单不存在' ? '工单不存在' : '关闭失败'))
            return false
        } finally {
            if (!controller.signal.aborted) {
                write.current = null
                await refresh()
                setBusy(false)
            }
        }
    }

    return { ticket, draft, busy, loadError, actionError, refresh, submit,
        edit: (value: string) => { setDraft(value); setActionError('') },
        clearError: () => setActionError('') }
}
