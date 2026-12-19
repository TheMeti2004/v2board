import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { HttpError } from '../../../shared/http'
import { adminPost, testAdminEmail, tr } from '../../api'
import { AdminModal } from '../../components/GroupDialog'
import { previewLabels } from '../../locales/preview'
import { message } from '../Plans/messages'
import { useUnsavedChanges } from '../Plans/usePlanActions'
import { tabs, type Action, type Field, type Option, type Tab, type Values } from './fields'
import { fetchSettings, formState, loadSettings, type Settings } from './model'
import './settings.css'

const tabKeys = Object.keys(tabs) as Tab[]
type Operation = Action | 'load' | 'save'

export function SystemSettings() {
    const { t, rtl } = window.adminI18n
    const [settings, setSettings] = useState<Settings>()
    const languageHost = useRef<HTMLDivElement>(null)
    const [languageDirty, setLanguageDirty] = useState(false)
    const [tab, setTab] = useState<Tab>('site')
    const [draft, setDraft] = useState<Values>({})
    const [validate, setValidate] = useState(false)
    const [busy, setBusy] = useState(true)
    const [confirmation, setConfirmation] = useState<Action | 'save'>()
    const [error, setError] = useState('')
    const [success, setSuccess] = useState('')
    const [stale, setStale] = useState(false)
    const [newPath, setNewPath] = useState('')
    const active = useRef<AbortController | null>(null)
    const scroll = useRef<HTMLDivElement>(null)
    const [arrows, setArrows] = useState({ back: false, forward: false })
    const form = settings && formState(tab, settings, draft)
    const disabled = busy || stale
    useUnsavedChanges(languageDirty || !!form?.dirty || (busy && !!settings))

    // Keep this draft mounted across tab changes and ordinary settings saves.
    const ready = !!settings
    useEffect(() => {
        if (ready && languageHost.current) return window.mountLanguageSettings?.(languageHost.current, setLanguageDirty)
    }, [ready])

    useEffect(() => {
        void run('load')
        return () => active.current?.abort()
    }, [])

    useEffect(() => {
        if (newPath) location.replace('/' + newPath + location.search + '#/config/system')
    }, [newPath])

    function measureTabs() {
        const element = scroll.current
        if (!element) return
        const offset = Math.abs(element.scrollLeft)
        const width = element.parentElement!.parentElement!.clientWidth
        const overflow = element.scrollWidth > width
        setArrows({ back: overflow && offset > 1, forward: overflow && offset + element.clientWidth < element.scrollWidth - 1 })
    }

    function revealTab() {
        const strip = scroll.current
        const selected = strip?.querySelector('[aria-selected="true"]')
        if (!strip || !selected) return
        // Only move the strip, never the form or the document beneath it.
        const bounds = strip.getBoundingClientRect()
        const box = selected.getBoundingClientRect()
        if (box.left < bounds.left) strip.scrollBy(box.left - bounds.left, 0)
        else if (box.right > bounds.right) strip.scrollBy(box.right - bounds.right, 0)
    }

    useLayoutEffect(revealTab, [tab, !!settings])

    useLayoutEffect(() => {
        if (!scroll.current) return
        measureTabs()
        const observer = new ResizeObserver(() => {
            revealTab()
            measureTabs()
        })
        observer.observe(scroll.current)
        observer.observe(scroll.current.firstElementChild!)
        return () => observer.disconnect()
    }, [!!settings])

    function reset() {
        setValidate(false)
        setDraft({})
        setError('')
        setSuccess('')
    }

    function select(next: Tab) {
        if (disabled) return
        if (next === tab || (form?.dirty && !window.confirm(message('unsaved')))) {
            document.getElementById('tab-' + tab)?.focus({ preventScroll: true })
            revealTab()
            return
        }
        reset()
        setTab(next)
        document.getElementById('tab-' + next)?.focus({ preventScroll: true })
    }

    function navigate(event: KeyboardEvent) {
        const step = rtl ? -1 : 1
        const index = tabKeys.indexOf(tab)
        let next: number
        switch (event.key) {
            case 'Home': next = 0; break
            case 'End': next = tabKeys.length - 1; break
            case 'ArrowRight': next = index + step; break
            case 'ArrowLeft': next = index - step; break
            default: return
        }
        event.preventDefault()
        select(tabKeys[(next + tabKeys.length) % tabKeys.length]!)
    }

    function change(name: string, value: string, remove = false) {
        const next = { ...draft, [name]: value }
        if (!remove && value === (settings?.saved[name] ?? '')) delete next[name]
        setDraft(next)
        setError('')
        setSuccess('')
    }

    function save() {
        if (!form?.dirty || disabled) return
        const invalid = Object.keys(form.errors)[0]
        if (invalid) {
            setValidate(true)
            document.getElementById('setting-' + invalid)?.focus()
            return
        }
        if ('secure_path' in form.payload) setConfirmation('save')
        else void run('save')
    }

    async function run(operation: Operation) {
        if (active.current && !active.current.signal.aborted) return
        const controller = new AbortController()
        active.current = controller
        const { signal } = controller
        setBusy(true)
        setError('')
        setSuccess('')
        let saved = false
        try {
            if (operation === 'load') {
                const data = await loadSettings(signal)
                if (signal.aborted) return
                setSettings(data)
                setStale(false)
            } else if (operation === 'save' && form && settings) {
                saved = await adminPost('config/save', form.payload, signal) === true
                if (signal.aborted) return
                if (!saved) throw new Error('Unconfirmed save')
                reset()
                if (typeof form.payload.secure_path === 'string') {
                    setNewPath(form.payload.secure_path)
                    return
                }
                const data = await fetchSettings(signal)
                if (signal.aborted) return
                setSettings({ ...settings, ...data })
                setSuccess(t('保存成功'))
            } else if (operation === 'test-mail' || operation === 'webhook') {
                const email = operation === 'test-mail'
                const ok = email ? await testAdminEmail(signal) : await adminPost('config/setTelegramWebhook', {}, signal) === true
                if (signal.aborted) return
                if (ok) setSuccess(t(email ? '发送成功' : 'webhook 设置成功'))
                else setError(t(email ? '发送失败' : '请求失败'))
            }
        } catch (reason) {
            if (signal.aborted) return
            if (operation === 'save' && saved) {
                setStale(true)
                setError(tr('Saved. Reload the settings to continue.', 'ذخیره شد. برای ادامه تنظیمات را دوباره بارگیری کنید.', '已保存，请重新加载设置。'))
            } else if (operation === 'save' && !(reason instanceof HttpError && reason.status < 500)) {
                // A lost response can conceal a successful update. Never replay a write automatically.
                setStale(true)
                setError(tr('Save could not be confirmed. Reload the settings and check before saving again.',
                    'ذخیره تأیید نشد. پیش از تلاش دوباره، تنظیمات را بازخوانی و بررسی کنید.', '无法确认保存结果，请重新加载设置并核对后再保存。'))
            } else {
                if (operation === 'load') setStale(true)
                setError(operation === 'save' ? message('invalid') : t('请求失败'))
            }
        } finally {
            if (!signal.aborted) {
                setConfirmation(undefined)
                setBusy(false)
                active.current = null
            }
        }
    }

    function control(field: Field) {
        const { name, kind, options, unit, action, download } = field
        const value = form?.values[name] ?? ''
        const invalid = validate && form?.errors[name]
        const id = 'setting-' + name
        const props = {
            id, name, disabled, 'data-testid': 'system-' + name,
            'aria-describedby': [field.hint && id + '-hint', invalid && id + '-error'].filter(Boolean).join(' ') || undefined,
            'aria-invalid': !!invalid,
        }
        if (action) return <button {...props} type="button" className="ant-btn ant-btn-primary"
            disabled={disabled || form?.dirty} onClick={() => setConfirmation(action)}>
            {t(action === 'test-mail' ? '发送测试邮件' : '一键设置')}
        </button>
        if (kind === 'switch' || kind === 'appearance') {
            const light = kind === 'appearance'
            const checked = value === (light ? 'light' : '1')
            return <button {...props} type="button" role="switch" aria-checked={checked}
                className={'ant-switch' + (checked ? ' ant-switch-checked' : '') + (disabled ? ' ant-switch-disabled' : '')}
                onClick={() => change(name, light ? checked ? 'dark' : 'light' : checked ? '0' : '1')}>
                <span className="ant-switch-inner">{light && t(checked ? '亮' : '暗')}</span>
            </button>
        }
        if (options && settings) {
            let choices: Option[]
            if (options === 'plans') choices = [['0', t('不启用')], ...settings.plans]
            else if (options === 'templates') choices = settings.templates
            else choices = options.map(([key, label]) => [key, t(label)])
            return <select {...props} className="form-control" value={value} onChange={event => change(name, event.target.value)}>
                {!choices.some(([key]) => key === value) && <option value={value} disabled>{value || t(field.placeholder ?? '请选择')}</option>}
                {choices.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
        }
        const placeholder = t(field.placeholder ?? '请输入')
        if (kind === 'list' || kind === 'urls') return <textarea {...props} className="form-control" value={value}
            dir={name === 'commission_withdraw_method' ? 'auto' : 'ltr'} rows={name === 'deposit_bounus' ? 2 : 4}
            placeholder={placeholder} onChange={event => change(name, event.target.value)} />
        if (kind === 'secret') {
            const configured = settings?.configured.has(name)
            const removing = draft[name] === ''
            return <>
                <input {...props} type="password" dir="ltr" autoComplete="new-password" className="form-control"
                    disabled={disabled || removing} value={value} onChange={event => change(name, event.target.value)}
                    placeholder={configured && !removing ? tr('Configured. Enter a replacement to change it.', 'برای تغییر، مقدار جدید را وارد کنید.', '已设置，输入新值即可替换。') : placeholder} />
                {configured && name !== 'secure_path' && <label className="mt-1 mb-0">
                    <input type="checkbox" checked={removing} disabled={disabled} onChange={event => change(name, '', event.target.checked)} />
                    {' '}{tr('Remove saved value', 'حذف مقدار ذخیره‌شده', '删除已保存的值')}
                </label>}
            </>
        }
        const input = <input {...props} className={unit ? 'ant-input ant-input-lg' : 'form-control'}
            dir={name === 'app_name' || name === 'app_description' ? 'auto' : 'ltr'}
            inputMode={kind === 'integer' ? 'numeric' : kind === 'number' ? 'decimal' : kind === 'url' ? 'url' : 'text'}
            placeholder={download ? '1.0.0' : placeholder} value={value} onChange={event => change(name, event.target.value)} />
        if (unit) return <span className="ant-input-group ant-input-group-lg" dir="ltr">
            {input}<span className="ant-input-group-addon" aria-hidden="true">{t(unit)}</span>
        </span>
        if (download) return <>
            {input}
            <input id={'setting-' + download} name={download} data-testid={'system-' + download} className="form-control mt-1"
                aria-label={t(field.hint!)} aria-invalid={!!(validate && form?.errors[download])}
                aria-describedby={validate && form?.errors[download] ? id + '-error' : undefined}
                disabled={disabled} dir="ltr" inputMode="url" placeholder={tr('Download URL', 'نشانی دانلود', '下载地址')}
                value={form?.values[download] ?? ''} onChange={event => change(download, event.target.value)} />
        </>
        return input
    }

    function arrow(forward: boolean) {
        const side = forward === rtl ? 'prev' : 'next'
        const enabled = forward ? arrows.forward : arrows.back
        return <button type="button" className={'ant-tabs-tab-' + side + ' ant-tabs-tab-arrow-show' + (enabled ? '' : ' ant-tabs-tab-btn-disabled')}
            aria-label={t(forward ? '下一页' : '上一页')} disabled={!enabled}
            onClick={() => scroll.current?.scrollBy({ left: scroll.current.clientWidth * (side === 'prev' ? -1 : 1) })}>
            <i aria-hidden="true" className={'fa fa-angle-' + (side === 'prev' ? 'left' : 'right')} />
        </button>
    }

    const overflow = arrows.forward || arrows.back
    const warning = tab === 'email' ? t('如果你更改了本页配置，需要对队列服务进行重启。另外本页配置优先级高于.env中邮件配置。')
        : tab === 'app' ? t('用于自有客户端(APP)的版本管理及更新')
        : tab === 'frontend' && <>{t('如果你采用前后分离的方式部署V2board管理端，那么本页配置将不会生效。了解')}{' '}
            <b><a href="https://docs.v2board.com/use/advanced.html#前后分离" rel="noreferrer" target="_blank">{t('前后分离')}</a></b></>
    const confirmTitle = t(confirmation === 'test-mail' ? '发送测试邮件' : confirmation === 'webhook' ? '设置Webhook' : '保存')

    return <div className="system-settings mb-0 block border-bottom" data-testid="system-settings" aria-busy={busy}>
        {!settings && busy && <div role="status" className="text-center p-4">{t('正在加载')}</div>}
        {form && <div className="ant-tabs ant-tabs-top ant-tabs-large">
            <div className="ant-tabs-bar ant-tabs-top-bar ant-tabs-large-bar">
                <div className={'ant-tabs-nav-container' + (overflow ? ' ant-tabs-nav-container-scrolling' : '')}>
                    {overflow && arrow(false)}
                    <div className="ant-tabs-nav-wrap">
                        <div ref={scroll} className="ant-tabs-nav-scroll" onScroll={measureTabs}>
                            <div className="ant-tabs-nav" role="tablist" aria-labelledby="plan-title" onKeyDown={navigate}>
                                {tabKeys.map(key => <button key={key} type="button" role="tab" id={'tab-' + key}
                                    data-testid={'system-tab-' + key} aria-selected={tab === key} tabIndex={tab === key ? 0 : -1}
                                    aria-controls={tab === key ? 'system-panel' : undefined} disabled={disabled}
                                    className={'ant-tabs-tab' + (tab === key ? ' ant-tabs-tab-active' : '')}
                                    onClick={() => select(key)}>
                                    {t(tabs[key])}
                                    {tab === key && <span className="ant-tabs-ink-bar w-100" />}
                                </button>)}
                            </div>
                        </div>
                    </div>
                    {overflow && arrow(true)}
                </div>
            </div>
            <div id="system-panel" role="tabpanel" aria-labelledby={'tab-' + tab}>
                {warning && <div className="block-content"><div className="row"><div className="col-lg-12">
                    <div className="alert alert-warning" role="alert"><p className="mb-0">{warning}</p></div>
                </div></div></div>}
                {form.visible.map(field => {
                    const id = 'setting-' + field.name
                    const invalid = validate && (form.errors[field.name] || (field.download && form.errors[field.download]))
                    return <div className={'row system-row' + (field.when ? ' v2board-config-children' : '')} key={field.name}>
                        <div className="col-lg-6">
                            <label className="d-block system-label" htmlFor={id}>
                                {t(field.title)}{field.unit && <span className="sr-only"> ({t(field.unit)})</span>}
                            </label>
                            {field.hint && <div className="system-description" id={id + '-hint'}>{t(field.hint)}</div>}
                        </div>
                        <div className={'col-lg-6 ' + (rtl ? 'text-left' : 'text-right')}>
                            {control(field)}
                            {invalid && <div className="text-danger" role="alert" id={id + '-error'}>{invalid}</div>}
                        </div>
                    </div>
                })}
                {window.mountLanguageSettings && <div ref={languageHost} hidden={tab !== 'site'} />}
            </div>
        </div>}
        {(form?.dirty || error || success) && <div className="system-actions bg-white border-top d-flex align-items-center justify-content-end">
            {error && <div role="alert" className="ant-alert ant-alert-error">{error}</div>}
            {success && <div role="status" className="ant-alert ant-alert-success">{success}</div>}
            {stale && <button className="ant-btn" type="button" data-testid="system-retry" disabled={busy}
                onClick={() => run('load')}>{previewLabels().retry}</button>}
            {form?.dirty && <>
                <button className="ant-btn" type="button" data-testid="system-cancel" disabled={busy}
                    onClick={() => { setDraft({}); setValidate(false); if (!stale) setError('') }}>{t('取消')}</button>
                <button className="ant-btn ant-btn-primary" type="button" data-testid="system-save"
                    disabled={disabled} onClick={save}>{t(busy ? '正在加载' : '保存')}</button>
            </>}
        </div>}
        {confirmation && <AdminModal kind="confirm" title={confirmTitle} submit={confirmTitle} feedback={null}
            busy={busy} disabled={busy} onClose={() => setConfirmation(undefined)} onSubmit={() => run(confirmation)}>
            {confirmation === 'test-mail' ? t('邮件将会发送到当前登陆用户邮箱')
                : confirmation === 'webhook' ? t('对机器人进行Webhook设置，不设置将无法收到Telegram通知。')
                : tr('This changes the admin address. The panel will reopen at the new path.',
                    'نشانی مدیریت تغییر می‌کند و پنل در مسیر جدید باز خواهد شد.', '管理地址将更改，面板将在新路径重新打开。')}
        </AdminModal>}
    </div>
}
