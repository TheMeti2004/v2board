import { createElement, useEffect, useRef, useState, type ReactNode } from 'react'
import { previewLabels } from '../locales/preview'

const menu = [
    { label: '仪表盘', href: '#/dashboard', icon: 'speedometer' },
    { label: '设置' },
    { label: '系统配置', href: '#/config/system', icon: 'equalizer' },
    { label: '支付配置', href: '#/config/payment', icon: 'credit-card' },
    { label: '主题配置', href: '#/config/theme', icon: 'magic-wand' },
    { label: '服务器' },
    { label: '节点管理', href: '#/server/manage', icon: 'layers' },
    { label: '权限组管理', href: '#/server/group', icon: 'wrench' },
    { label: '路由管理', href: '#/server/route', icon: 'shuffle' },
    { label: '财务' },
    { label: '订阅管理', href: '#/plan', icon: 'bag' },
    { label: '订单管理', href: '#/order', icon: 'list' },
    { label: '优惠券管理', href: '#/coupon', icon: 'present' },
    { label: '礼品卡管理', href: '#/giftcard', icon: 'star' },
    { label: '用户' },
    { label: '用户管理', href: '#/user', icon: 'users' },
    { label: '公告管理', href: '#/notice', icon: 'speech' },
    { label: '工单管理', href: '#/ticket', icon: 'support' },
    { label: '知识库管理', href: '#/knowledge', icon: 'bulb' },
    { label: '指标' },
    { label: '队列监控', href: '#/queue', icon: 'bar-chart' },
]

export function AdminLayout({ email, children, path = '/plan' }: { email: string, children: ReactNode, path?: string }) {
    const { t, rtl, picker } = window.adminI18n
    const { title, version, theme } = window.settings
    const activeHref = '#' + (path.startsWith('/ticket/') ? '/ticket' : path)
    const activeLabel = menu.find(item => item.href === activeHref)?.label ?? '仪表盘'
    const siteName = title || 'V2Board'
    const darkHeader = theme.header === 'dark'
    const [open, setOpen] = useState(false)
    const toggleButton = useRef<HTMLButtonElement>(null)
    const closeButton = useRef<HTMLButtonElement>(null)

    useEffect(() => {
        if (!open) return
        closeButton.current?.focus()
        const desktop = window.matchMedia?.('(min-width: 992px)')
        const closeOnResize = () => setOpen(false)
        desktop?.addEventListener('change', closeOnResize)
        return () => {
            desktop?.removeEventListener('change', closeOnResize)
            toggleButton.current?.focus()
        }
    }, [open])

    const classes = [
        'sidebar-o side-scroll page-header-fixed main-content-boxed side-trans-enabled',
        rtl && 'sidebar-r',
        theme.sidebar === 'dark' && 'sidebar-dark',
        darkHeader && 'page-header-dark',
        open && 'sidebar-o-xs',
    ].filter(Boolean).join(' ')

    return (
        <div id="page-container" className={classes} data-testid="plan-preview"
            onKeyDown={event => { if (event.key === 'Escape') setOpen(false) }}>
            {open && <div className="v2board-nav-mask d-block" aria-hidden="true" onClick={() => setOpen(false)} />}
            <nav id="sidebar" aria-label={previewLabels().menu}>
                <div className="smini-hidden bg-header-dark">
                    <div className="content-header justify-content-lg-center bg-black-10">
                        <a className="link-fx font-size-lg text-white text-truncate" href="/">
                            <span className="text-white-75">{siteName}</span>
                        </a>
                        <button type="button" className="btn text-white d-lg-none" ref={closeButton}
                            aria-label={t('关闭')} onClick={() => setOpen(false)}>
                            <i className="fa fa-times-circle" aria-hidden="true" />
                        </button>
                    </div>
                </div>
                <div className="content-side content-side-full">
                    <ul className="nav-main">
                        {menu.map(item => {
                            if (!item.href) {
                                return <li key={item.label} className="nav-main-heading">{t(item.label)}</li>
                            }
                            const active = item.href === activeHref
                            return (
                                <li key={item.href} className="nav-main-item">
                                    <a className={active ? 'nav-main-link active' : 'nav-main-link'}
                                        href={item.href} aria-current={active ? 'page' : undefined}
                                        onClick={() => setOpen(false)}>
                                        <i className={`nav-main-link-icon si si-${item.icon}`} aria-hidden="true" />
                                        <span className="nav-main-link-name">{t(item.label)}</span>
                                    </a>
                                </li>
                            )
                        })}
                    </ul>
                </div>
                <div className="v2board-copyright text-truncate">
                    {siteName} <bdi dir="ltr">v{version.split('.').slice(0, 3).join('.')}</bdi>
                </div>
            </nav>
            <header id="page-header" inert={open}>
                <div className="content-header">
                    <button type="button" ref={toggleButton} className={`btn mr-1 d-lg-none ${darkHeader ? 'btn-primary' : ''}`}
                        aria-label={previewLabels().menu} aria-controls="sidebar" aria-expanded={open}
                        onClick={() => setOpen(true)}>
                        <i className="fa fa-fw fa-bars" aria-hidden="true" />
                    </button>
                    <div id="plan-title" role="heading" aria-level={1} className={`v2board-container-title ${darkHeader ? 'text-white' : 'text-black'}`}>
                        {t(activeLabel)}
                    </div>
                    {picker(createElement)}
                    {email && (
                        <div className={`preview-user text-truncate ${darkHeader ? 'text-white' : 'text-black'}`} title={email}>
                            <i className="fa fa-user-circle" aria-hidden="true" />
                            <bdi dir="ltr" className="d-none d-sm-inline ml-1">{email}</bdi>
                            <span className="sr-only d-sm-none">{email}</span>
                        </div>
                    )}
                </div>
            </header>
            <main id="main-container" inert={open}>
                <div className="p-0 p-lg-4">{children}</div>
            </main>
        </div>
    )
}
