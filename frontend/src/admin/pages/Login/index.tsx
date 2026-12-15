import { createElement, useEffect, useRef, useState, type FormEvent } from 'react'
import { HttpError } from '../../../shared/http'
import { login, tr } from '../../api'
import { showModal } from '../../components/GroupDialog'
import './login.css'

function deniedMessage() {
    return tr('This account does not have administrator access.', 'این حساب به پنل مدیریت دسترسی ندارد.', '此账号没有管理员权限。')
}

function loginFailure(error: unknown) {
    if (error instanceof HttpError) {
        const { status, serverMessage } = error
        if (status === 403) return deniedMessage()
        if (status === 422) {
            return tr('Check your email address and password.', 'ایمیل و رمز عبور را بررسی کنید.', '请检查邮箱和密码。')
        }
        // The passport controller also reports password lockouts as HTTP 500.
        if (status === 429 || /^(There are too many password errors|密码错误次数过多)/.test(serverMessage)) {
            return tr('Too many sign-in attempts. Try again later.', 'تعداد تلاش‌های ورود بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.', '登录尝试次数过多，请稍后再试。')
        }
        if (serverMessage === 'Your account has been suspended' || serverMessage === '该账户已被停止使用') {
            return tr('Your account has been suspended.', 'حساب شما تعلیق شده است.', '该账户已被停止使用。')
        }
        if (serverMessage === 'Incorrect email or password' || serverMessage === '邮箱或密码错误') {
            return tr('Incorrect email or password.', 'ایمیل یا رمز عبور اشتباه است.', '邮箱或密码错误。')
        }
    }
    return tr('Could not sign in. Please try again.', 'ورود انجام نشد. دوباره تلاش کنید.', '登录失败，请重试。')
}

export function Login({ denied, invalidLink }: { denied?: boolean, invalidLink?: boolean }) {
    const { t, picker } = window.adminI18n
    const { logo, title, background_url } = window.settings
    const email = useRef<HTMLInputElement>(null)
    const password = useRef<HTMLInputElement>(null)
    const pending = useRef<AbortController | null>(null)
    const [busy, setBusy] = useState(false)
    const [help, setHelp] = useState(false)
    const [error, setError] = useState(denied ? deniedMessage() : invalidLink ?
        tr('This sign-in link is invalid or expired.', 'پیوند ورود نامعتبر است یا منقضی شده.', '登录链接无效或已过期。') : '')
    const [invalid, setInvalid] = useState<'email' | 'password' | null>(null)

    useEffect(() => () => pending.current?.abort(), [])

    function clearError() {
        setError('')
        setInvalid(null)
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (pending.current || !email.current || !password.current) return
        const address = email.current.value.trim()
        const secret = password.current.value
        if (!/^[^\s@]+@[^\s@]+$/.test(address)) {
            setInvalid('email')
            setError(tr('Enter a valid email address.', 'یک نشانی ایمیل معتبر وارد کنید.', '请输入有效的邮箱地址。'))
            email.current.focus()
            return
        }
        if (Array.from(secret).length < 8) {
            setInvalid('password')
            setError(tr('Enter at least 8 characters for your password.', 'رمز عبور باید حداقل ۸ نویسه داشته باشد.', '密码至少需要 8 个字符。'))
            password.current.focus()
            return
        }
        clearError()
        const controller = new AbortController()
        pending.current = controller
        setBusy(true)
        try {
            await login(address, secret, controller.signal)
        } catch (reason) {
            if (!controller.signal.aborted) setError(loginFailure(reason))
        } finally {
            pending.current = null
            if (!controller.signal.aborted) setBusy(false)
        }
    }

    return (
        <div id="page-container">
            <main id="main-container">
                <div className="v2board-background"
                    style={background_url ? { backgroundImage: `url(${JSON.stringify(background_url)})` } : undefined} />
                <div className="no-gutters v2board-auth-box overflow-auto">
                    <div className="admin-login w-100 m-auto">
                        <div className="mx-2 mx-sm-0">
                            <div className="block block-rounded block-transparent block-fx-pop w-100 mb-0 overflow-hidden bg-image">
                                <form className="bg-white block-content block-content-full px-lg-4 py-md-4 py-lg-4"
                                    aria-labelledby="login-title" aria-busy={busy} method="post" noValidate onSubmit={submit}>
                                    <div className="mb-3 text-center">
                                        <a className="font-size-h1" href="#/login">
                                            {logo ? <img className="v2board-logo mb-3 mw-100" src={logo} alt={title || 'V2Board'} />
                                                : <span className="text-dark">{title || 'V2Board'}</span>}
                                        </a>
                                        <p className="font-size-sm text-muted mb-3" id="login-title">{t('登录到管理中心')}</p>
                                        {picker(createElement)}
                                    </div>
                                    {error && <div role="alert" id="login-error" className="alert alert-danger">{error}</div>}
                                    <div className="form-group">
                                        <label className="sr-only" htmlFor="login-email">{t('邮箱')}</label>
                                        <input ref={email} id="login-email" name="email" type="text" inputMode="email"
                                            className="form-control form-control-alt" placeholder={t('邮箱')} autoComplete="username"
                                            required disabled={busy} onChange={clearError} aria-invalid={invalid === 'email'}
                                            aria-describedby={invalid === 'email' ? 'login-error' : undefined} />
                                    </div>
                                    <div className="form-group">
                                        <label className="sr-only" htmlFor="login-password">{t('密码')}</label>
                                        <input ref={password} id="login-password" name="password" type="password"
                                            className="form-control form-control-alt" placeholder={t('密码')} autoComplete="current-password"
                                            required disabled={busy} onChange={clearError} aria-invalid={invalid === 'password'}
                                            aria-describedby={invalid === 'password' ? 'login-error' : undefined} />
                                    </div>
                                    <div className="form-group mb-0">
                                        <button className="btn btn-block btn-primary font-w400" type="submit"
                                            data-testid="login-submit" disabled={busy}>
                                            {busy ? <span className="spinner-border spinner-border-sm" role="status">
                                                <span className="sr-only">{t('正在加载')}</span>
                                            </span> : <span><i className="si si-login mr-1" aria-hidden="true" />{t('登入')}</span>}
                                        </button>
                                    </div>
                                </form>
                                <div className="text-center bg-gray-lighter p-3 px-4">
                                    <button type="button" className="bg-transparent border-0 p-0 text-body"
                                        aria-haspopup="dialog" onClick={() => setHelp(true)}>{t('忘记密码')}</button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
                {help && (
                    <dialog ref={showModal} className="admin-modal ant-modal-mask ant-modal-centered login-help"
                        aria-labelledby="login-help-title" aria-describedby="login-help-content" onCancel={() => setHelp(false)}>
                        <div className="ant-modal ant-modal-confirm ant-modal-confirm-info">
                            <div className="ant-modal-content">
                                <div className="ant-modal-body">
                                    <div className="ant-modal-confirm-body-wrapper">
                                        <div className="ant-modal-confirm-body">
                                            <i className="anticon fa fa-info-circle" aria-hidden="true" />
                                            <span id="login-help-title" className="ant-modal-confirm-title">{t('忘记密码')}</span>
                                            <div id="login-help-content" className="ant-modal-confirm-content">
                                                <div>{t('在站点目录下执行命令找回密码')}</div>
                                                <code dir="ltr">{t('php artisan reset:password 管理员邮箱')}</code>
                                            </div>
                                        </div>
                                        <div className="ant-modal-confirm-btns">
                                            <button type="button" className="ant-btn ant-btn-primary"
                                                onClick={() => setHelp(false)}>{t('我知道了')}</button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </dialog>
                )}
            </main>
        </div>
    )
}
