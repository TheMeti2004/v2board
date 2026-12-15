import { afterEach, beforeEach, expect, it } from 'vitest'
import { clearSelections, remember } from '../src/admin/selection'
import { goFiltered, readFilters } from '../src/admin/components/Records'
import { readTicketFilters, ticketQuery } from '../src/admin/pages/Tickets/filters'
import { queryString } from '../src/admin/api'

beforeEach(() => localStorage.setItem('authorization', 'session-a'))
afterEach(() => {
    localStorage.clear()
    clearSelections()
    history.replaceState(null, '', '/')
})

it('only restores a filter on its own page, never after switching admin sessions', () => {
    const filters = [{ key: 'email', condition: '模糊', value: 'sample@example.test' }]
    goFiltered('/user', filters)
    const previous = location.hash
    expect(previous).toMatch(/^#\/user\?view=[0-9a-f-]+$/)
    expect(readFilters()).toEqual(filters)
    location.hash = previous.replace('/user', '/order')
    expect(readFilters()).toEqual([])
    location.hash = previous
    expect(readFilters()).toEqual(filters)
    localStorage.setItem('authorization', 'session-b')
    expect(readFilters()).toEqual([])
    localStorage.setItem('authorization', 'session-a')
    expect(readFilters()).toEqual([])
})

it('keeps ticket searches in the open tab, out of the ticket detail URL', () => {
    const filters = { status: 0, current: 2, reply_status: [0], email: 'sample@example.test' }
    location.hash = '#/ticket/1' + ticketQuery(filters)
    expect(location.hash).not.toContain('sample')
    expect(readTicketFilters()).toEqual(filters)
    clearSelections()
    expect(readTicketFilters().email).toBe('')
    expect(readTicketFilters().reply_status).toEqual([0])
})

it('does not drop zero statuses or alter the Laravel filter operator', () => {
    const query = new URLSearchParams(queryString({status:0,reply_status:[0],filter:[{condition:'模糊',value:'a+b'}]}))
    expect(query.get('status')).toBe('0')
    expect(query.get('reply_status[0]')).toBe('0')
    expect(query.get('filter[0][condition]')).toBe('模糊')
    expect(query.get('filter[0][value]')).toBe('a+b')
    expect(remember('/user','secret')).not.toContain('secret')
})
