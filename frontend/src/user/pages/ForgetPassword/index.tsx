import { useEffect, useRef, useState, type FormEvent } from 'react'
import { post, userError } from '../../api'
import { t } from '../../i18n'
import { AuthBox } from '../../layout/AuthBox'
import { Captcha, SendCode, useGuest } from '../../layout/Verification'
import { signOut } from '../../session'

export function ForgetPassword() {
    const { config, error: configError } = useGuest()
    const [address, setAddress] = useState('')
    const [captcha, setCaptcha] = useState('')
    const [captchaKey, setCaptchaKey] = useState(0)
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(false)
    const pending = useRef<AbortController | null>(null)
    useEffect(() => () => pending.current?.abort(), [])

    const email = address.trim()
    const needsCaptcha = config?.is_recaptcha === 1
    const message = error || configError || (needsCaptcha && !config.recaptcha_site_key ? t('error') : '')

    function resetCaptcha() {
        if (!needsCaptcha) return
        setCaptcha('')
        setCaptchaKey(key => key + 1)
    }

    async function resetPassword(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (pending.current) return

        const form = event.currentTarget
        const fields = new FormData(form)
        const code = String(fields.get('email_code') ?? '').trim()
        const password = String(fields.get('password') ?? '')
        if (!email || !code || !password || !fields.get('confirmation')) {
            setError(t('required'))
            form.querySelector<HTMLInputElement>('input:invalid')?.focus()
            return
        }
        if (!/^\d{6}$/.test(code)) {
            setError(t('invalidCode'))
            form.querySelector<HTMLInputElement>('[name="email_code"]')?.focus()
            return
        }
        if (password !== fields.get('confirmation')) {
            setError(t('passwordMismatch'))
            form.querySelector<HTMLInputElement>('[name="confirmation"]')?.focus()
            return
        }

        const controller = new AbortController()
        pending.current = controller
        setError('')
        setBusy(true)
        try {
            const success = await post<boolean>('passport/auth/forget', {
                email, email_code: code, password,
            }, controller.signal)
            if (controller.signal.aborted) return
            if (success === true) signOut()
            else setError(t('error'))
        } catch (reason) {
            if (!controller.signal.aborted) setError(userError(reason))
        } finally {
            pending.current = null
            if (!controller.signal.aborted) setBusy(false)
        }
    }

    return (
        <AuthBox links={<a className="font-size-sm text-muted" href="#/login">{t('返回登入')}</a>}>
            <form method="post" noValidate onSubmit={resetPassword} onChange={() => setError('')}
                aria-busy={busy} aria-label={t('重置密码')} aria-describedby={message ? 'forget-error' : undefined}>
                {message && <div role="alert" id="forget-error" className="alert alert-danger">{message}</div>}
                <div className="form-group">
                    <input type="text" name="email" inputMode="email" autoComplete="username" data-testid="forget-email"
                        className="form-control form-control-alt" placeholder={t('邮箱')} aria-label={t('邮箱')}
                        value={address} onChange={event => setAddress(event.target.value)} required disabled={busy} />
                </div>
                {needsCaptcha && config.recaptcha_site_key &&
                    <Captcha key={captchaKey} siteKey={config.recaptcha_site_key} onChange={setCaptcha} />}
                <div className="form-group form-row">
                    <div className="col-9">
                        <input type="text" name="email_code" inputMode="numeric" autoComplete="one-time-code"
                            className="form-control form-control-alt" data-testid="forget-code" required disabled={busy}
                            placeholder={t('邮箱验证码')} aria-label={t('邮箱验证码')} />
                    </div>
                    <div className="col-3">
                        <SendCode email={email} isforget={1} captcha={needsCaptcha ? captcha : undefined}
                            disabled={busy || !config || (needsCaptcha && !captcha)}
                            onSent={() => { setError(''); resetCaptcha() }}
                            onError={failure => {
                                setError(failure)
                                if (failure) resetCaptcha()
                            }} />
                    </div>
                </div>
                <div className="form-group">
                    <input type="password" name="password" autoComplete="new-password" data-testid="forget-password"
                        className="form-control form-control-alt" placeholder={t('密码')} aria-label={t('新密码')}
                        required disabled={busy} />
                </div>
                <div className="form-group">
                    <input type="password" name="confirmation" autoComplete="new-password" data-testid="forget-confirm"
                        className="form-control form-control-alt" placeholder={t('密码')} aria-label={`${t('确认')} ${t('新密码')}`}
                        required disabled={busy} />
                </div>
                <div className="form-group mb-0">
                    <button className="btn btn-block btn-primary font-w400" type="submit"
                        data-testid="forget-submit" disabled={busy}>
                        {busy ? <span className="spinner-border spinner-border-sm" role="status">
                            <span className="sr-only">{t('loading')}</span>
                        </span> : <span><i className="si si-support mr-1" aria-hidden="true" />{t('重置密码')}</span>}
                    </button>
                </div>
            </form>
        </AuthBox>
    )
}
