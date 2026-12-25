import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { isDark, saveDarkMode } from '../../shared/darkMode'
import { locale, rtl, t } from '../i18n'
import { signOut } from '../session'
import { Language } from './Language'
import { useAccount } from './Account'

const narrow = window.matchMedia('(max-width: 991.98px)')
function subscribeWidth(notify: () => void) {
  narrow.addEventListener('change',notify)
  return () => narrow.removeEventListener('change',notify)
}

const menu = [
  ['仪表盘','/dashboard','speedometer'], ['使用文档','/knowledge','book-open'],
  ['订阅'], ['购买订阅','/plan','bag'], ['节点状态','/node','check'],
  ['财务'], ['我的订单','/order','list'], ['我的邀请','/invite','users'],
  ['用户'], ['个人中心','/profile','user'], ['我的工单','/ticket','support'], ['流量明细','/traffic','bar-chart'],
] as const

export function UserLayout({path, children}: {path:string; children:ReactNode}) {
  const account = useAccount()
  const mobile = useSyncExternalStore(subscribeWidth, () => narrow.matches)
  const [sidebar, setSidebar] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [dark, setDark] = useState(isDark)
  const dropdown = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const closeMenu = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!mobile) setSidebar(false)
    else if (sidebar) closeMenu.current?.focus()
  },[sidebar,mobile])
  const settings = window.settings
  const darkHeader = settings.theme.header === 'dark'
  const section = '/' + path.split('/')[1]
  const title = path.startsWith('/plan/') ? '配置订阅' : path.startsWith('/order/') ? '订单详情'
    : menu.find(([,href]) => href === section)?.[0]
  const button = darkHeader ? 'btn btn-primary' : 'btn'
  useEffect(() => {
    function close(event:KeyboardEvent) {
      if (event.key === 'Escape') {
        setSidebar(false)
        setExpanded(false)
        if (sidebar) requestAnimationFrame(() => opener.current?.focus())
        if (expanded) dropdown.current?.querySelector('button')?.focus()
      }
    }
    function outside(event:PointerEvent) {
      if (!dropdown.current?.contains(event.target as Node)) setExpanded(false)
    }
    document.addEventListener('keydown',close)
    document.addEventListener('pointerdown',outside)
    return () => {
      document.removeEventListener('keydown',close)
      document.removeEventListener('pointerdown',outside)
    }
  },[sidebar,expanded])

  function toggleTheme() {
    saveDarkMode(!dark)
    setDark(!dark)
  }
  return <div id="page-container" className={[locale, 'sidebar-o side-scroll page-header-fixed main-content-boxed side-trans-enabled',
    rtl && 'sidebar-r', settings.theme.sidebar === 'dark' && 'sidebar-dark', darkHeader && 'page-header-dark',
    sidebar && 'sidebar-o-xs'].filter(Boolean).join(' ')}>
    <button className="skip-main" type="button" disabled={sidebar}
      onClick={() => document.getElementById('main-container')?.focus()}>{t('跳到主要内容')}</button>
    {sidebar && <div className="v2board-nav-mask" onClick={() => {setSidebar(false);requestAnimationFrame(() => opener.current?.focus())}} />}
    <nav id="sidebar" aria-label={t('menu')} inert={mobile && !sidebar}>
      <div className="smini-hidden bg-header-dark">
        <div className="content-header justify-content-lg-center bg-white-10">
          <a className="font-size-lg text-white" href="#/"><span className="text-white-75">{settings.title || 'V2Board'}</span></a>
          <button type="button" ref={closeMenu} className="btn text-white ml-2 d-lg-none" onClick={() => {setSidebar(false);requestAnimationFrame(() => opener.current?.focus())}}
            aria-label={t('关闭')}><i className="fa fa-times-circle" /></button>
        </div>
      </div>
      <div className="content-side content-side-full">
        <ul className="nav-main">{menu.map(([key,href,icon]) => href ?
          <li key={href} className="nav-main-item">
            <a href={'#'+href} className={'nav-main-link' + (section===href?' active':'')}
              aria-current={path===href?'page':undefined} onClick={() => setSidebar(false)}>
              <i className={'nav-main-link-icon si si-'+icon} />
              <span className="nav-main-link-name">{t(key)}</span>
            </a>
          </li> : <li className="nav-main-heading" key={key}>{t(key)}</li>)}</ul>
      </div>
      <div className="v2board-copyright">{settings.title} v{settings.version}</div>
    </nav>
    <header id="page-header" inert={mobile && sidebar}>
      <div className="content-header">
        <div className="user-header-start">
          <button ref={opener} type="button" data-testid="user-menu" className={button+' mr-1 d-lg-none'}
            aria-label={t('menu')} aria-expanded={sidebar} aria-controls="sidebar" onClick={() => setSidebar(!sidebar)}>
            <i className="fa fa-fw fa-bars" />
          </button>
          <span role="heading" aria-level={1} className={'v2board-container-title '+ (darkHeader?'text-white':'text-black')}>{title && t(title)}</span>
        </div>
        <div className="user-tools">
          <button type="button" className={button+' mr-1'} aria-label={t('darkMode')} data-testid="user-dark"
            aria-pressed={dark} onClick={toggleTheme}><i className={dark ? 'fa fa-moon':'fa fa-sun'} /></button>
          <Language />
          <div className="dropdown d-inline-block" ref={dropdown} onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) setExpanded(false)
          }}>
            <button type="button" data-testid="user-account" className={button} aria-label={account.email}
              aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
              <i className="fa fa-user-circle" />
              <bdi dir="ltr" className="d-none d-lg-inline-block ml-1 user-email">{account.email}</bdi>
              <i className="fa fa-fw fa-angle-down ml-1" />
            </button>
            {expanded && <div className="dropdown-menu dropdown-menu-right show p-2">
              <a className="dropdown-item" href="#/profile" tabIndex={0} onClick={() => setExpanded(false)}>
                <i className="far fa-fw fa-user mr-1" /> {t('个人中心')}</a>
              <button type="button" className="dropdown-item" data-testid="user-logout" onClick={() => {
                if (window.dispatchEvent(new Event('user:leave',{cancelable:true}))) signOut()
              }}><i className="far fa-fw fa-arrow-alt-circle-left mr-1" /> {t('登出')}</button>
            </div>}
          </div>
        </div>
      </div>
    </header>
    <main id="main-container" tabIndex={-1} inert={mobile && sidebar}>{children}</main>
  </div>
}
