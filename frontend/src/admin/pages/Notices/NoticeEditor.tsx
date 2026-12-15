import { useRef, useState, type ReactNode } from 'react'
import { AdminModal } from '../../components/GroupDialog'
import { useUnsavedChanges } from '../Plans/usePlanActions'

export interface NoticeFields {
    id?: number
    title: string
    content: string
    tags: string[] | null
    img_url: string | null
}

interface Props {
    original?: NoticeFields
    busy: boolean
    feedback: ReactNode
    close: () => void
    save: (fields: NoticeFields) => void
}

export function NoticeEditor({ original, busy, feedback, close, save }: Props) {
    const { t } = window.adminI18n
    const form = useRef<HTMLFormElement>(null)
    const [title, setTitle] = useState(original?.title ?? '')
    const [content, setContent] = useState(original?.content ?? '')
    const [tags, setTags] = useState(original?.tags ?? [])
    const [tag, setTag] = useState('')
    const [url, setUrl] = useState(original?.img_url ?? '')
    const [submitted, setSubmitted] = useState(false)
    const dirty = title !== (original?.title ?? '') || content !== (original?.content ?? '') ||
        url !== (original?.img_url ?? '') || !!tag || JSON.stringify(tags) !== JSON.stringify(original?.tags ?? [])
    useUnsavedChanges(dirty || busy)

    const nextTags = tag.trim() && !tags.includes(tag.trim()) ? [...tags, tag.trim()] : tags
    const invalid = {
        title: !title.trim() && t('标题不能为空'),
        content: !content.trim() && t('内容不能为空'),
        img_url: !!url.trim() && !URL.canParse(url.trim()) && t('图片URL格式不正确'),
    }

    function submit() {
        setSubmitted(true)
        const key = (Object.keys(invalid) as (keyof typeof invalid)[]).find(field => invalid[field])
        if (key) {
            form.current?.querySelector<HTMLElement>('[name="' + key + '"]')?.focus()
            return
        }
        save({ id: original?.id, title: title.trim(), content, tags: nextTags.length ? nextTags : null,
            img_url: url.trim() || null })
    }

    function control(key: keyof typeof invalid) {
        return {
            id: 'notice-' + key, name: key, 'data-testid': 'notice-' + key, className: 'ant-input',
            disabled: busy, 'aria-invalid': submitted && !!invalid[key],
            'aria-describedby': submitted && invalid[key] ? 'notice-error-' + key : undefined,
        }
    }

    function field(key: keyof typeof invalid | 'tags', label: string, input: ReactNode) {
        return <div className="form-group">
            <label htmlFor={'notice-' + key}>{t(label)}</label>
            {input}
            {submitted && key !== 'tags' && invalid[key] && <div role="alert" className="text-danger"
                id={'notice-error-' + key}>{invalid[key]}</div>}
        </div>
    }

    return <AdminModal kind="notice" title={t(original ? '编辑公告' : '新建公告')} submit={t('提交')}
        busy={busy} disabled={busy} feedback={feedback} onClose={close} onSubmit={submit}>
        <form ref={form} noValidate onSubmit={event => { event.preventDefault(); submit() }}>
            {field('title', '标题', <input {...control('title')} value={title} dir="auto" maxLength={255} required
                placeholder={t('请输入公告标题')} onChange={event => setTitle(event.target.value)} />)}
            {field('content', '公告内容', <textarea {...control('content')} value={content} dir="auto" rows={12} required
                placeholder={t('请输入公告内容')} onChange={event => setContent(event.target.value)} />)}
            {field('tags', '公告标签', <div className="notice-tags ant-input d-flex flex-wrap align-items-center">
                {tags.map((value, index) => <button key={index} type="button" className="ant-tag" disabled={busy}
                    aria-label={t('删除') + ' · ' + value} onClick={() => {
                        setTags(tags.filter((_, n) => n !== index))
                        form.current?.querySelector<HTMLInputElement>('[name="tags"]')?.focus()
                    }}><bdi>{value}</bdi> <span aria-hidden="true">×</span></button>)}
                <input id="notice-tags" name="tags" data-testid="notice-tags" dir="auto" value={tag}
                    disabled={busy} placeholder={t('输入后回车添加标签')} onChange={event => setTag(event.target.value)}
                    onKeyDown={event => {
                        if (event.nativeEvent.isComposing) return
                        if (event.key === 'Enter') {
                            event.preventDefault()
                            setTags(nextTags)
                            setTag('')
                        } else if (event.key === 'Backspace' && !tag) setTags(tags.slice(0, -1))
                    }} />
            </div>)}
            {field('img_url', '图片URL', <input {...control('img_url')} value={url} type="url" dir="ltr" maxLength={255}
                placeholder={t('请输入图片URL')} onChange={event => setUrl(event.target.value)} />)}
        </form>
    </AdminModal>
}
