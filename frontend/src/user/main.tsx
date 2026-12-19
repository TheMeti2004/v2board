import '../../../public/theme/default/assets/i18n/zh-CN.js'
import '../../../public/theme/default/assets/i18n/zh-TW.js'
import '../../../public/theme/default/assets/i18n/en-US.js'
import '../../../public/theme/default/assets/i18n/ja-JP.js'
import '../../../public/theme/default/assets/i18n/vi-VN.js'
import '../../../public/theme/default/assets/i18n/ko-KR.js'
import '../../../public/theme/default/assets/i18n/fa-IR.js'
import '../../../public/theme/default/assets/i18n/ru-RU.js'
import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { get, userError } from './api'
import { cacheLegacyLocale, locale, rtl, t } from './i18n'
import { AccountContext, type Account } from './layout/Account'
import { darkMode, isDark } from '../shared/darkMode'
import { UserLayout } from './layout/UserLayout'
import { Entry } from './pages/Entry'
import { ForgetPassword } from './pages/ForgetPassword'
import { Login } from './pages/Login'
import { Register } from './pages/Register'
import { clearPendingActions, hasSession, loginTarget } from './session'
import { customerPage } from './routes'
import './user.css'

function PrivatePage({path}: {path:string}) {
  const [account,setAccount] = useState<Account>()
  const [error,setError] = useState('')
  useEffect(() => {
    if (!hasSession()) {
      location.replace(loginTarget(location.hash.slice(1)))
      return
    }
    const controller = new AbortController()
    const {signal} = controller
    get<Account>('user/info',signal).then(data => {
      if (!data || !data.email) throw Error('Missing account')
      if (!signal.aborted) setAccount(data)
    }).catch(reason => {
      if (!signal.aborted) setError(userError(reason))
    })
    return () => controller.abort()
  },[path])

  if (error) return <div role="alert" className="alert alert-danger">{error}
    <button className="btn btn-link" onClick={() => location.reload()}>{t('retry')}</button></div>
  if (!account) return <div role="status" className="spinner-grow text-primary m-4"><span className="sr-only">{t('loading')}</span></div>
  const page = customerPage(path)
  // The ticket conversation uses the full viewport, including its own header.
  return <AccountContext.Provider value={account}>
    {path.startsWith('/ticket/') ? page : <UserLayout path={path}>{page}</UserLayout>}
  </AccountContext.Provider>
}

function Route({hash}: {hash:string}) {
  const path = hash.split('?')[0]!.slice(1).replace(/\/$/, '') || '/'
  switch (path) {
    case '/': return <Entry />
    case '/login': return <Login />
    case '/register': return <Register />
    case '/forgetpassword': return <ForgetPassword />
    default: return <PrivatePage path={path} />
  }
}

export function mount() {
  const root = createRoot(document.getElementById('root')!)
  document.documentElement.lang = locale
  document.documentElement.dir = rtl ? 'rtl' : 'ltr'
  cacheLegacyLocale()
  if (isDark()) darkMode(true)
  function clear() { flushSync(() => root.render(null)) }
  function navigate() {
    // The preview loader accepts both #dashboard and #/dashboard.
    const hash = location.hash.replace(/^#\/*/, '#/')
    if (hash !== location.hash) history.replaceState(history.state, '', hash)
    window.scrollTo(0,0)
    root.render(<Route key={hash} hash={hash} />)
  }
  window.addEventListener('user:navigate',navigate)
  window.addEventListener('user:logout',event => {
    clear()
    if (location.hash === (event as CustomEvent<string>).detail) navigate()
  })
  window.addEventListener('storage',event => {
    if (event.storageArea !== localStorage || (event.key && event.key !== 'authorization')) return
    clear()
    clearPendingActions()
    navigate()
  })
  window.addEventListener('pageshow', event => { if (event.persisted) { clear(); navigate() } })
  navigate()
}
