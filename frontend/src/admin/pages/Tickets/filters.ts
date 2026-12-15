import { recall, remember } from '../../selection'

export interface TicketFilters {
    status: number
    reply_status: number[]
    email: string
    current: number
}

export function readTicketFilters(): TicketFilters {
    const params = new URLSearchParams(location.hash.split('?')[1])
    const status = params.get('status') === '1' ? 1 : 0
    const replies = params.getAll('reply_status')
    const current = Number(params.get('current'))
    return {
        status,
        reply_status: status ? [] : [1, 0].filter(value => replies.includes(String(value))),
        email: recall('/ticket', params.get('view')) ?? '',
        current: Number.isSafeInteger(current) && current > 0 ? current : 1,
    }
}

// Keep navigation separate from Laravel's array syntax for the fetch request.
export function ticketQuery(filters: TicketFilters) {
    const params = new URLSearchParams()
    if (filters.status || filters.reply_status.length) params.set('status', String(filters.status))
    for (const reply of filters.reply_status) params.append('reply_status', String(reply))
    if (filters.email) params.set('view', remember('/ticket', filters.email))
    if (filters.current > 1) params.set('current', String(filters.current))
    return params.size ? '?' + params : ''
}

export function ticketListHref() {
    return '#/ticket' + ticketQuery(readTicketFilters())
}
