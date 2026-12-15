import { createElement, useRef, useState, type ComponentProps } from 'react'
import { tr } from '../../api'

// Keep HTML, URLs and article placeholders inert. Only emit React elements for recognized formatting.
function inline(line: string) {
    return line.split(/(\*\*[^*\n]+\*\*|~{2}[^~\n]+~{2}|`[^`\n]+`|\*[^*\n]+\*)/g).map((token, i) => {
        if (i % 2 === 0) return token
        if (token.startsWith('**')) return <strong key={i}>{token.slice(2, -2)}</strong>
        if (token.startsWith('~~')) return <del key={i}>{token.slice(2, -2)}</del>
        if (token.startsWith('`')) return <code key={i}>{token.slice(1, -1)}</code>
        return <em key={i}>{token.slice(1, -1)}</em>
    })
}

function preview(body: string) {
    return body.split(/^```[^\n]*$/m).map((block, i) => i % 2
        ? <pre key={i}>{block}</pre>
        : <div key={i}>{block.split('\n').map((line, n) => {
            const heading = line.match(/^(#{1,6}) (.*)$/)
            if (heading) return createElement('h' + heading[1]!.length, { key: n }, inline(heading[2]!))
            if (line.startsWith('> ')) return <blockquote key={n}>{inline(line.slice(2))}</blockquote>
            return <div key={n}>{line ? inline(line.replace(/^[-*] /, '• ')) : <br />}</div>
        })}</div>)
}

interface EditorProps extends ComponentProps<'textarea'> {
    value: string
    language: string
    update: (body: string) => void
}

export function BodyEditor({ update, language, ...input }: EditorProps) {
    const textarea = useRef<HTMLTextAreaElement>(null)
    const [split, setSplit] = useState(true)
    const [full, setFull] = useState(false)
    const tools = [
        ['font-size', tr('Heading', 'عنوان', '标题'), '## '],
        ['bold', tr('Bold', 'پررنگ', '加粗'), '**', '**'],
        ['italic', tr('Italic', 'مورب', '斜体'), '*', '*'],
        ['strikethrough', tr('Strikethrough', 'خط‌خورده', '删除线'), '~~', '~~'],
        ['list-unordered', tr('Bulleted list', 'فهرست نشانه‌دار', '无序列表'), '- '],
        ['list-ordered', tr('Numbered list', 'فهرست شماره‌دار', '有序列表'), '1. '],
        ['quote', tr('Quote', 'نقل‌قول', '引用'), '> '],
        ['code', tr('Inline code', 'کد درون متن', '行内代码'), '`', '`'],
        ['code-block', tr('Code block', 'بلوک کد', '代码块'), '```\n', '\n```'],
        ['image', tr('Image', 'تصویر', '图片'), '![', '](https://)'],
        ['link', tr('Link', 'پیوند', '链接'), '[', '](https://)'],
    ] as const
    function insert(before: string, after = '') {
        const node = textarea.current!
        const { selectionStart: start, selectionEnd: end, value } = node
        update(value.slice(0, start) + before + value.slice(start, end) + after + value.slice(end))
        node.focus()
        requestAnimationFrame(() => node.setSelectionRange(start + before.length, end + before.length))
    }

    const direction = language === 'fa-IR' ? 'rtl' : 'auto'
    const previewLabel = tr('Preview', 'پیش‌نمایش', '预览')
    return <div className={'rc-md-editor' + (full ? ' full' : '')} onKeyDown={event => {
        if (full && event.key === 'Escape') { event.preventDefault(); setFull(false) }
    }} onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFull(false)
    }}>
        <div className="rc-md-navigation">
            <div className="navigation-nav">
                <div className="button-wrap">
                    {tools.map(([icon, label, before, after]) =>
                        <button key={icon} type="button" className="button" title={label} aria-label={label}
                            disabled={input.disabled} onClick={() => insert(before, after)}>
                            <i className={'rmel-iconfont rmel-icon-' + icon} aria-hidden="true" />
                        </button>)}
                    <button className="button" type="button" aria-label={previewLabel} title={previewLabel}
                        aria-pressed={split} data-testid="knowledge-preview" onClick={() => setSplit(!split)}>
                        <i className="rmel-iconfont rmel-icon-view-split" aria-hidden="true" />
                    </button>
                    <button className="button" type="button" aria-label={tr('Full screen', 'تمام‌صفحه', '全屏')}
                        aria-pressed={full} onClick={() => setFull(!full)}>
                        <i className={'rmel-iconfont rmel-icon-fullscreen' + (full ? '-exit' : '')} aria-hidden="true" />
                    </button>
                </div>
            </div>
        </div>
        <div className="editor-container">
            <div className="section sec-md">
                <textarea {...input} ref={textarea} className="section-container input" dir={direction} lang={language} />
            </div>
            {split && <div className="section sec-html">
                <div className="section-container html-wrap" role="region" aria-label={previewLabel}
                    tabIndex={0} lang={language} dir={direction}>{preview(input.value)}</div>
            </div>}
        </div>
    </div>
}
