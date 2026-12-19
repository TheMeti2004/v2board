import { useEffect, useRef, useState, type ReactNode } from 'react'
import { adminGet } from '../../api'
import { Drawer } from '../../components/Records'
import { previewLabels } from '../../locales/preview'
import { message } from '../Plans/messages'
import { useUnsavedChanges } from '../Plans/usePlanActions'
import { BodyEditor } from './BodyEditor'

const registry = window.settings?.preferences?.locales
const languages = new Map((window.settings?.articleLanguages ?? ['en-US'])
    .map(code => [code, registry?.[code]?.name ?? code] as const))
const required = { title: '标题不能为空', category: '分类不能为空', language: '语言不能为空', body: '内容不能为空' }
type Field = keyof typeof required
type Draft = Record<Field, string>
const fields = Object.keys(required) as Field[]
const empty: Draft = { title: '', category: '', language: '', body: '' }

interface Props {
    id?: number
    categories: string[]
    busy: boolean
    feedback: ReactNode
    close: () => void
    save: (article: Draft & { id?: number }) => void
}

export function ArticleDrawer({ id, categories, busy, feedback, close, save }: Props) {
    const { t } = window.adminI18n
    const [original, setOriginal] = useState<Draft | undefined>(id ? undefined : empty)
    const [draft, setDraft] = useState(empty)
    const [retry, setRetry] = useState(0)
    const [failed, setFailed] = useState(false)
    const [submitted, setSubmitted] = useState(false)
    const form = useRef<HTMLFormElement>(null)
    const dirty = !!original && fields.some(key => original[key] !== draft[key])
    useUnsavedChanges(dirty)

    useEffect(() => {
        if (!id) return
        const controller = new AbortController()
        const { signal } = controller
        adminGet<Draft & { id: number }>('knowledge/fetch', { id }, signal).then(article => {
            if (signal.aborted) return
            if (article.id !== id || fields.some(key => typeof article[key] !== 'string')) throw new Error()
            const { title, category, language, body } = article
            const values = { title, category, language, body }
            setOriginal(values)
            setDraft(values)
        }).catch(() => { if (!signal.aborted) setFailed(true) })
        return () => controller.abort()
    }, [id, retry])

    function cancel() {
        if (!dirty || window.confirm(message('unsaved'))) close()
    }

    function submit() {
        if (!original || busy) return
        setSubmitted(true)
        const invalid = fields.find(key => !draft[key].trim())
        if (invalid) {
            form.current?.querySelector<HTMLElement>('[name="' + invalid + '"]')?.focus()
            return
        }
        save({ ...draft, title: draft.title.trim(), category: draft.category.trim(), ...(id && { id }) })
    }

    function control(key: Field) {
        const invalid = submitted && !draft[key].trim()
        return {
            id: 'knowledge-' + key, name: key, 'data-testid': 'knowledge-' + key, value: draft[key],
            required: true, disabled: busy, 'aria-invalid': invalid,
            'aria-describedby': invalid ? 'knowledge-error-' + key : undefined,
            onChange: (event: { target: { value: string } }) => setDraft({ ...draft, [key]: event.target.value }),
        }
    }

    function field(key: Field, label: string, input: ReactNode) {
        return <div className="form-group">
            <label htmlFor={'knowledge-' + key}>{t(label)}</label>
            {input}
            {submitted && !draft[key].trim() && <div role="alert" className="text-danger"
                id={'knowledge-error-' + key}>{t(required[key])}</div>}
        </div>
    }

    return <Drawer title={t(id ? '编辑知识' : '新增知识')} busy={busy} onClose={cancel} footer={<>
        {feedback}
        <button type="button" className="ant-btn" onClick={cancel} disabled={busy} data-testid="knowledge-cancel">
            {t('取消')}
        </button>
        <button type="submit" className="ant-btn ant-btn-primary" form="knowledge" disabled={busy || !original}
            data-testid="knowledge-save">{t(busy ? '正在加载' : '提交')}</button>
    </>}>
        {failed ? <div role="alert">
            <p>{t('请求失败')}</p>
            <button type="button" className="ant-btn" onClick={() => { setFailed(false); setRetry(retry + 1) }}>
                {previewLabels().retry}
            </button>
        </div> : !original ? <div role="status">{t('正在加载')}</div> :
            <form id="knowledge" ref={form} noValidate onSubmit={event => { event.preventDefault(); submit() }}>
                {field('title', '标题', <input {...control('title')} className="ant-input" dir="auto" maxLength={255}
                    placeholder={t('请输入知识标题')} />)}
                {field('category', '分类', <>
                    <input {...control('category')} className="ant-input" dir="auto" list="knowledge-categories"
                        maxLength={255} placeholder={t('请输入分类，分类将会自动归集')} />
                    <datalist id="knowledge-categories">
                        {categories.map(category => <option key={category} value={category} />)}
                    </datalist>
                </>)}
                {field('language', '语言', <select {...control('language')} className="ant-input">
                    <option value="" disabled>{t('请选择知识语言')}</option>
                    {draft.language && !languages.has(draft.language) && <option>{draft.language}</option>}
                    {Array.from(languages, ([code, name]) => <option key={code} value={code}>{name}</option>)}
                </select>)}
                {field('body', '内容', <BodyEditor {...control('body')} language={draft.language}
                    update={body => setDraft({ ...draft, body })} />)}
            </form>}
    </Drawer>
}
