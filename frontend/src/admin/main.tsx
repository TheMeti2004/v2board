// Use the same editable dictionaries in the legacy UI and the compiled entry.
import '../../../public/assets/admin/i18n.js'
import '../../../public/assets/admin/i18n/en-US.js'
import '../../../public/assets/admin/i18n/fa-IR.js'
import '../../../public/assets/admin/i18n/ru-RU.js'
import { useEffect, useState } from 'react'
import { get, HttpError } from '../shared/http'
import { darkMode, isDark } from '../shared/darkMode'
import { checkAdmin, continueToAdmin, exchangeLogin, tr } from './api'
import { Login } from './pages/Login'
import { Entry } from './pages/Entry'
import { pageFor } from './routes'
import { clearSelections } from './selection'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { expired } from './pages/Plans/usePlanActions'
import { AdminLayout } from './layout/AdminLayout'
import { Plans } from './pages/Plans'
import { fetchPlans, type PlanState } from './pages/Plans/planApi'
import './admin.css'

function PlanPage() {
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

type Access = 'checking' | 'guest' | 'denied' | 'invalid-link' | 'admin' | 'error'

function Preview({ path, expiredSession }: { path: string, expiredSession: boolean }) {
    const [access, setAccess] = useState<Access>('checking')
    const [email, setEmail] = useState('')
    const entry = path === '/'
    const login = path === '/login'
    useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        async function start() {
            const session = localStorage.getItem('authorization')
            const url = new URL(location.href)
            const params = new URLSearchParams(url.hash.split('?')[1])
            const verify = params.get('verify')
            if (login && verify) {
                params.delete('verify')
                url.hash = '#/login' + (params.size ? '?' + params : '')
                history.replaceState(history.state, '', url.href)
                try {
                    await exchangeLogin(verify, signal)
                } catch (reason) {
                    if (!signal.aborted) setAccess(reason instanceof HttpError && reason.status === 403 ? 'denied' : 'invalid-link')
                }
                return
            }
            if (expiredSession || !session || (login && history.state?.adminDestination)) return setAccess('guest')
            const admin = await checkAdmin(signal, session)
            if (signal.aborted) return
            if (!admin) return setAccess('denied')
            if (login) return continueToAdmin()
            if (!entry && path !== '/plan') {
                const user = await get('user/info', signal)
                if (signal.aborted) return
                if (!user || typeof user !== 'object' || !('email' in user) || typeof user.email !== 'string')
                    throw new HttpError(502)
                setEmail(user.email)
            }
            setAccess('admin')
        }
        start().catch(error => {
            if (signal.aborted) return
            if (login || (error instanceof HttpError && [401,403].includes(error.status))) setAccess('guest')
            else setAccess('error')
        })
        return () => controller.abort()
    }, [entry, login, path, expiredSession])

    useEffect(() => {
        if (entry || login || (access !== 'guest' && access !== 'denied')) return
        clearSelections()
        history.replaceState({ adminDestination: location.hash, denied: access === 'denied' }, '', '#/login')
        document.documentElement.classList.remove('admin-plans')
        window.dispatchEvent(new Event('admin:navigate'))
    }, [entry, login, access])

    if (access === 'checking') return <div role="status" className="text-center p-4">{window.adminI18n.t('正在加载')}</div>
    if (access === 'error') return <div role="alert" className="text-center p-4">
        <p>{window.adminI18n.t('请求失败')}</p>
        <button className="ant-btn" onClick={() => location.reload()}>{tr('Try again','تلاش دوباره','重试')}</button>
    </div>
    if (entry) return <Entry authenticated={access === 'admin'} />
    if (login) return <Login denied={access === 'denied' || history.state?.denied === true} invalidLink={access === 'invalid-link'} />
    if (access !== 'admin') return null
    if (path === '/plan') return <PlanPage />
    if (path.startsWith('/ticket/')) return pageFor(path)
    return <AdminLayout path={path} email={email}>{pageFor(path)}</AdminLayout>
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
    document.documentElement.classList.add('admin-preview')
    if (isDark()) darkMode(true)
    const app = createRoot(root)
    let generation = 0
    function render(expiredSession = false) {
        const path = location.hash.slice(1).split('?')[0]?.replace(/\/$/, '') || '/'
        app.render(<Preview key={++generation} path={path} expiredSession={expiredSession} />)
    }
    function leaveSession() {
        clearSelections()
        // Unmount first so the previous user's draft and unload guards cannot survive a session change.
        history.replaceState(null, '', '#/login')
        document.documentElement.classList.remove('admin-plans')
        flushSync(() => render(true))
    }
    window.addEventListener('admin:navigate', () => render())
    window.addEventListener('pageshow', event => { if (event.persisted) location.reload() })
    window.addEventListener('admin:session-ended', leaveSession)
    window.addEventListener('storage', event => {
        if (event.key === 'authorization' || event.key === null) leaveSession()
    })
    flushSync(() => render())
}
