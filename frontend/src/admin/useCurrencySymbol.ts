import { useEffect, useState } from 'react'
import { adminGet } from './api'

export function useCurrencySymbol() {
    const [symbol, setSymbol] = useState('')
    useEffect(() => {
        const controller = new AbortController()
        adminGet<{ site: { currency_symbol: string } }>('config/fetch', { key: 'site' }, controller.signal)
            .then(({ site }) => {
                if (!controller.signal.aborted && typeof site.currency_symbol === 'string') setSymbol(site.currency_symbol)
            })
            .catch(() => { /* Keep the form usable without the optional currency symbol. */ })
        return () => controller.abort()
    }, [])

    return symbol
}
