import { useEffect, useRef, useState } from 'react'
import { HttpError } from '../../../shared/http'
import { adminPost, tr } from '../../api'
import { AdminModal } from '../../components/GroupDialog'
import { previewLabels } from '../../locales/preview'
import { failure, message } from '../Plans/messages'
import { useUnsavedChanges } from '../Plans/usePlanActions'
import { fetchThemes, fetchValues, saveValues, type Catalog, type Field, type Theme, type Values } from './model'
import './themes.css'

type Operation = 'list' | 'open' | 'save' | 'activate'
type Editor = { theme: Theme, saved?: Values, changes: Record<string, string>, success?: boolean }
const knownErrors = new Set(['主题不存在', '主题配置文件有误', '参数有误', '修改失败', '保存失败'])

export function ThemeSettings() {
    const { t, rtl } = window.adminI18n
    const [catalog, setCatalog] = useState<Catalog>()
    const [editor, setEditor] = useState<Editor>()
    const [pending, setPending] = useState<Operation | undefined>('list')
    const [retry, setRetry] = useState<'list' | 'open'>()
    const [error, setError] = useState('')
    const active = useRef<AbortController | null>(null)
    const dirty = !!editor && Object.keys(editor.changes).length > 0
    const writing = pending === 'save' || pending === 'activate'
    const disabled = !!pending || !!retry
    useUnsavedChanges(dirty || writing)

    useEffect(() => {
        void run('list')
        return () => active.current?.abort()
    }, [])

    async function run(operation: Operation, theme = editor?.theme) {
        if (active.current && !active.current.signal.aborted) return
        if (operation === 'open' && dirty && !window.confirm(message('unsaved'))) return
        const controller = new AbortController()
        active.current = controller
        const { signal } = controller
        setPending(operation)
        setError('')
        setRetry(undefined)
        let committed = false
        try {
            if (operation === 'open' && theme) {
                setEditor({ theme, changes: {} })
                const saved = await fetchValues(theme, signal)
                if (!signal.aborted) setEditor({ theme, saved, changes: {} })
                return
            }
            if (operation === 'save' && editor?.saved && dirty) {
                const saved = await saveValues(editor.theme, { ...editor.saved, ...editor.changes }, signal)
                if (signal.aborted) return
                committed = true
                setEditor({ theme: editor.theme, saved, changes: {}, success: true })
            } else if (operation === 'activate' && theme) {
                const ok = await adminPost('config/save', { frontend_theme: theme.key }, signal)
                if (signal.aborted) return
                if (ok !== true) throw new TypeError('Unconfirmed activation')
                committed = true
            }
            const list = await fetchThemes(signal)
            if (!signal.aborted) setCatalog(list)
        } catch (reason) {
            if (signal.aborted) return
            const known = reason instanceof HttpError && knownErrors.has(reason.serverMessage)
            if (committed) {
                setError(message('reload'))
                setRetry('list')
            } else if ((operation === 'save' || operation === 'activate') &&
                !known && !(reason instanceof HttpError && reason.status < 500)) {
                // A failed cache refresh can follow a successful file write. Retry only the read.
                setError(operation === 'activate' ? message('unknown') : tr(
                    'Save could not be confirmed. Reload the theme settings before editing again.',
                    'ذخیره تأیید نشد. پیش از ویرایش دوباره، تنظیمات قالب را بازخوانی کنید.',
                    '无法确认保存结果，请重新加载主题设置。'))
                setRetry(operation === 'save' ? 'open' : 'list')
            } else {
                setError(known ? t(reason.serverMessage) : reason instanceof HttpError
                    ? failure(reason.status, reason.serverMessage) : t('请求失败'))
                if (operation === 'list' || operation === 'open') setRetry(operation)
            }
        } finally {
            if (!signal.aborted) {
                active.current = null
                setPending(undefined)
            }
        }
    }

    function close() {
        if (dirty && !window.confirm(message('unsaved'))) return
        if (pending === 'open') {
            active.current?.abort()
            setPending(undefined)
        }
        setEditor(undefined)
        if (retry !== 'list') {
            setRetry(undefined)
            setError('')
        }
    }

    function control(field: Field, current: Editor) {
        const { name, placeholder } = field
        const initial = current.saved?.[name]
        const value = Object.hasOwn(current.changes, name) ? current.changes[name]! : String(initial ?? '')
        function change(next: string) {
            const changes = { ...current.changes, [name]: next }
            if (next === String(initial ?? '')) delete changes[name]
            setEditor({ ...current, changes, success: false })
            setError('')
        }
        const props = {
            name, id: 'theme-field-' + name, 'data-testid': 'theme-' + name, className: 'ant-input',
            value, disabled, placeholder,
        }
        const direction = /(?:url|html|code)$/i.test(name) ? 'ltr' : 'auto'
        if (field.type === 'select') return <select {...props} onChange={event => change(event.target.value)}>
            {!field.options.some(([key]) => key === value) && <option value={value} disabled>{value || placeholder}</option>}
            {field.options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </select>
        if (field.type === 'input') return <input {...props} dir={direction} onChange={event => change(event.target.value)} />
        if (field.type === 'textarea') return <textarea {...props} dir={direction} rows={5} onChange={event => change(event.target.value)} />
        return <input {...props} disabled value={tr('Unsupported field', 'فیلد پشتیبانی نمی‌شود', '不支持的字段')} />
    }

    const feedback = error && <div role="alert" className="ant-alert ant-alert-error">
        {error}{' '}
        {retry && <button className="ant-btn" type="button" data-testid="theme-retry" onClick={() => run(retry)}>
            {retry === 'list' && catalog ? previewLabels().refresh : previewLabels().retry}
        </button>}
    </div>
    const button = 'btn btn-sm rounded-pill btn-outline-light px-3'
    return <div className="theme-settings" data-testid="theme-settings" aria-busy={!!pending}>
        <div className="row mx-0">
            <div className="col-lg-12 px-0">
                <div className="alert alert-warning mb-0 mb-md-4" role="alert">
                    <p className="mb-0">{t('如果你采用前后分离的方式部署V2board，那么主题配置将不会生效。了解')}{' '}
                        <b><a href="https://docs.v2board.com/use/advanced.html#前后分离" rel="noreferrer" target="_blank">{t('前后分离')}</a></b>
                    </p>
                </div>
            </div>
        </div>
        {!editor && feedback}
        {pending && !editor && <div className="text-center p-4" role="status">{t('正在加载')}</div>}
        {catalog && !catalog.themes.length && <div className="text-center p-4" role="status">{t('暂无数据')}</div>}
        {catalog?.themes.map(theme => {
            const selected = theme.key === catalog.active
            return <div key={theme.key} data-testid="theme-card" data-theme={theme.key}
                className="block block-transparent bg-image mb-0 mb-md-3 bg-primary">
                <div className={'block-content block-content-full bg-gd-white-op-' + (rtl ? 'r' : 'l')}>
                    <div className="d-md-flex justify-content-md-between align-items-md-center">
                        <div className="p-2 py-4 text-break">
                            <h3 className="font-size-h4 font-w400 text-black mb-1"><bdi>{theme.name}</bdi></h3>
                            <p className="text-black-75 mb-0"><bdi>{theme.description}</bdi></p>
                        </div>
                        <div className="theme-actions d-flex flex-wrap p-2 py-4">
                            <button type="button" className={button} data-testid="theme-activate" disabled={selected || disabled}
                                onClick={() => run('activate', theme)}>{t(selected ? '当前主题' : '激活主题')}</button>
                            <button type="button" className={button} data-testid="theme-customize" disabled={disabled}
                                onClick={() => run('open', theme)}>{t('主题设置')}</button>
                        </div>
                    </div>
                </div>
            </div>
        })}
        {editor && <AdminModal kind="theme" title={t('主题设置') + ' · ' + editor.theme.name} submit={t('确定')}
            busy={writing} disabled={disabled || !dirty} feedback={feedback} onClose={close} onSubmit={() => run('save')}>
            {pending === 'open' && <div role="status">{t('正在加载')}</div>}
            {editor.saved && !editor.theme.fields.length && <div role="status">{t('暂无数据')}</div>}
            {editor.saved && editor.theme.fields.map(field => <div className="form-group" key={field.name}>
                <label htmlFor={'theme-field-' + field.name}>{field.label}</label>
                {control(field, editor)}
            </div>)}
            {editor.success && !error && <div role="status" className="ant-alert ant-alert-success">{t('保存成功')}</div>}
        </AdminModal>}
    </div>
}
