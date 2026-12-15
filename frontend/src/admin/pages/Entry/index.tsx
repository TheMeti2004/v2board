import { useEffect } from 'react'

export function Entry({ authenticated }: { authenticated: boolean }) {
    useEffect(() => {
        const root = /^(?:#\/?)?(?:\?(.*))?$/.exec(location.hash)
        if (!root) return

        const params = new URLSearchParams(root[1])
        for (const key of [...params.keys()]) {
            if (/^(auth_data|authorization|token|password)$/i.test(key)) params.delete(key)
        }
        const route = authenticated ? '#/dashboard' : '#/login'
        location.replace(params.size ? route + '?' + params : route)
    }, [authenticated])

    return null
}
