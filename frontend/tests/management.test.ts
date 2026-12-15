import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { adminDownload } from '../src/admin/api'
import { displayValue, makeDraft, validate, type GiftCard } from '../src/admin/pages/GiftCards/model'

beforeEach(() => {
    vi.stubGlobal('settings', { secure_path: 'test-admin' })
    vi.stubGlobal('adminI18n', { locale: 'zh-CN', t: (key: string) => key })
    localStorage.setItem('authorization', 'first')
})

afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
})

it.each(['sign-out', 'cancel'])('cancels a CSV during body transfer on %s', async action => {
    const controller = new AbortController()
    vi.stubGlobal('fetch', vi.fn(async () => ({
        ok: true,
        async blob() {
            if (action === 'sign-out') localStorage.removeItem('authorization')
            else controller.abort()
            return new Blob(['sample'])
        },
    })))
    await expect(adminDownload('coupon/generate', {}, 'codes.csv', controller.signal))
        .rejects.toMatchObject({ name: 'AbortError' })
})

const card: GiftCard = {
    id: 1, code: 'example', name: 'Test', type: 5, plan_id: 1, value: 0,
    limit_use: 1, started_at: 1700000000, ended_at: 1800000000,
}

it('keeps a lifetime gift distinct from days and uses the configured money symbol', () => {
    expect(displayValue(card, '€')).toBe('永久有效')
    expect(displayValue({ ...card, value: 3 }, '€')).toBe('3 天')
    expect(displayValue({ ...card, type: 1, value: 899 }, '€')).toBe('8.99 €')
})

it.each([1, 2, 3, 4, 5] as const)('round-trips an existing gift type %i', type => {
    const value = type === 5 || type === 4 ? 0 : 125
    const draft = makeDraft({ ...card, type, value, plan_id: type === 5 ? 1 : null })
    const {fields, errors} = validate(draft, new Map([[1, 'Demo']]), card.id)
    expect(errors).toEqual({})
    expect(fields).toMatchObject({ id: 1, code: card.code, type, started_at: card.started_at, ended_at: card.ended_at })
    if (type !== 4) expect(fields.value).toBe(value)
})
