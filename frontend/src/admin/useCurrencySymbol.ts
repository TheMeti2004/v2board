import { useEffect, useState } from 'react'
import { adminGet } from './api'

export async function fetchSiteCurrency(signal: AbortSignal) {
    const { site } = await adminGet<{ site: { currency?: string | null, currency_symbol?: string | null } }>(
        'config/fetch', { key: 'site' }, signal)
    if (site.currency === undefined && site.currency_symbol === undefined) throw new TypeError('Invalid currency')
    const code = site.currency?.trim() ?? ''
    const symbol = site.currency_symbol?.trim() ?? ''
    return { unit: code || symbol, symbol: symbol || code }
}

export function useSiteCurrency(enabled = true) {
    const [currency, setCurrency] = useState({ unit: '', symbol: '' })
    useEffect(() => {
        if (!enabled) return
        const controller = new AbortController()
        fetchSiteCurrency(controller.signal)
            .then(value => { if (!controller.signal.aborted) setCurrency(value) })
            .catch(() => { /* Keep the form usable without the optional currency symbol. */ })
        return () => controller.abort()
    }, [enabled])

    return currency
}

export function useCurrencySymbol() {
    return useSiteCurrency().symbol
}
