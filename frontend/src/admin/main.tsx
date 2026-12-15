import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { expired } from './pages/Plans/usePlanActions'
import { AdminLayout } from './layout/AdminLayout'
import { Plans } from './pages/Plans'
import { fetchPlans, type PlanState } from './pages/Plans/planApi'
import './admin.css'

function Preview() {
    const [state, setState] = useState<PlanState>({ status: 'loading' })

    useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        fetchPlans(signal).then(data => {
            if (!signal.aborted) setState({ status: 'ready', data })
        }).catch((error: unknown) => {
            if (signal.aborted) return
            controller.abort()
            if (expired(error)) return
            setState({ status: 'error' })
        })
        return () => controller.abort()
    }, [])

    return (
        <AdminLayout email={state.status === 'ready' ? state.data.email : ''}>
            <Plans state={state} />
        </AdminLayout>
    )
}

export function mount() {
    const root = document.getElementById('root')
    if (!root) throw new Error('Missing admin root')

    const { color } = window.settings.theme
    const theme = ['default', 'green', 'darkblue', 'black'].includes(color) ? color : 'default'
    const stylesheet = document.createElement('link')
    stylesheet.rel = 'stylesheet'
    stylesheet.href = `/assets/admin/theme/${theme}.css`
    document.head.appendChild(stylesheet)
    document.documentElement.classList.add('admin-plans')
    const app = createRoot(root)
    const leaveSession = () => {
        window.removeEventListener('admin:session-ended', leaveSession)
        const url = new URL(location.href)
        url.hash = '#/login'
        root.hidden = true
        app.unmount()
        location.replace(url.href)
    }
    window.addEventListener('admin:session-ended', leaveSession)
    window.addEventListener('storage', event => {
        if (event.key === 'authorization' || event.key === null) leaveSession()
    })
    flushSync(() => app.render(<Preview />))
}
