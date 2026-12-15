import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { HttpError } from '../shared/http'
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
            if (error instanceof HttpError && (error.status === 401 || error.status === 403)) {
                window.location.replace('#/login')
                return
            }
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
    flushSync(() => app.render(<Preview />))
}
