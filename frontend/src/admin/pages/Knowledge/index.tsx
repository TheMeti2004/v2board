import { useEffect, useRef, useState } from 'react'
import { HttpError } from '../../../shared/http'
import { adminGet, adminPost } from '../../api'
import { AdminModal } from '../../components/GroupDialog'
import { previewLabels } from '../../locales/preview'
import { timestamp } from '../Orders/model'
import { failure, message } from '../Plans/messages'
import { ArticleDrawer } from './ArticleDrawer'
import './knowledge.css'

interface Article {
    id: number
    title: string
    category: string
    updated_at: number
    show: number
}

type Panel = { action: 'edit', id?: number } | { action: 'drop', row: Article }

export function Knowledge() {
    const { t, rtl } = window.adminI18n
    const labels = previewLabels()
    const fixed = rtl ? 'ant-table-fixed-columns-in-body' : 'plan-fixed-right'
    const [list, setList] = useState<{ rows: Article[], categories: string[] }>()
    const [refresh, setRefresh] = useState(0)
    const [failed, setFailed] = useState(false)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [panel, setPanel] = useState<Panel>()
    const writing = useRef<AbortController | null>(null)
    const dragging = useRef<number | null>(null)
    const [sortMenu, setSortMenu] = useState<number>()

    useEffect(() => () => writing.current?.abort(), [])
    useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        Promise.all([
            adminGet<Article[]>('knowledge/fetch', {}, signal),
            adminGet<string[]>('knowledge/getCategory', {}, signal),
        ]).then(([rows, categories]) => {
            if (signal.aborted) return
            if (!Array.isArray(rows) || !Array.isArray(categories) || rows.some(row =>
                !Number.isSafeInteger(row.id) || typeof row.title !== 'string' || typeof row.category !== 'string'
            )) throw new Error()
            setList({ rows, categories: categories.map(String) })
        }).catch(() => { if (!signal.aborted) setFailed(true) })
        return () => controller.abort()
    }, [refresh])

    function reload() {
        setFailed(false)
        setList(undefined)
        setRefresh(n => n + 1)
    }

    function open(next?: Panel) {
        setSortMenu(undefined)
        setError('')
        setPanel(next)
    }

    async function change(action: 'save' | 'drop' | 'show' | 'sort', body: object) {
        if (writing.current || !list) return
        const controller = new AbortController()
        writing.current = controller
        setBusy(true)
        setError('')
        try {
            const ok = await adminPost<boolean>('knowledge/' + action, body, controller.signal)
            if (controller.signal.aborted) return
            if (ok !== true) throw new HttpError(502)
            open()
            reload()
        } catch (reason) {
            if (controller.signal.aborted) return
            setError(reason instanceof HttpError ? failure(reason.status, reason.serverMessage) : message('unknown'))
            // Visibility is toggled by the server, so read back before another toggle.
            if (!panel) reload()
        } finally {
            writing.current = null
            if (!controller.signal.aborted) setBusy(false)
        }
    }

    function move(from: number, to: number) {
        setSortMenu(undefined)
        if (!list || from === to || !list.rows[from] || !list.rows[to]) return
        const ids = list.rows.map(article => article.id)
        ids.splice(to, 0, ...ids.splice(from, 1))
        void change('sort', { knowledge_ids: ids })
    }

    const feedback = error && <div role="alert" className="ant-alert ant-alert-error">{error}</div>
    return <div className="block border-bottom knowledge" aria-busy={busy}>
        <div className="bg-white">
            <div className="plan-toolbar">
                <button className="ant-btn" type="button" disabled={busy || !list} data-testid="knowledge-add"
                    onClick={() => open({ action: 'edit' })}>
                    <i className="anticon" aria-hidden="true"><i className="si si-plus" /></i>
                    <span>{t('新增')}</span>
                </button>
            </div>
            {!panel && feedback}
            {failed ? <div role="alert" className="text-center p-4">
                <p>{t('请求失败')}</p>
                <button className="ant-btn" type="button" onClick={reload}>{labels.retry}</button>
            </div> : !list ? <div role="status" className="text-center p-4">
                <div className="spinner-grow text-primary" aria-hidden="true" />
                <span className="sr-only">{t('正在加载')}</span>
            </div> : <div className="ant-table">
                <div className="ant-table-scroll">
                    <div className="ant-table-body" role="region" aria-label={t('知识库管理')} tabIndex={0}>
                        <table aria-label={t('知识库管理')}>
                            <thead className="ant-table-thead"><tr>
                                {['排序', '文章ID', '显示', '标题', '分类'].map(key =>
                                    <th key={key} scope="col">{t(key)}</th>)}
                                <th scope="col" className="text-right">{t('更新时间')}</th>
                                <th scope="col" className={list.rows.length ? fixed : 'text-right'}>{t('操作')}</th>
                            </tr></thead>
                            <tbody className="ant-table-tbody">
                                {list.rows.map((row, index) => <tr key={row.id} data-row-key={row.id} className="bg-white"
                                    onDragOver={event => { if (dragging.current !== null) event.preventDefault() }}
                                    onDrop={event => {
                                        if (dragging.current === null) return
                                        event.preventDefault()
                                        move(dragging.current, index)
                                        dragging.current = null
                                    }}>
                                    <td>
                                        <div className="d-flex align-items-center" onBlur={event => {
                                            if (!event.currentTarget.contains(event.relatedTarget)) setSortMenu(undefined)
                                        }} onKeyDown={event => {
                                            if (event.key === 'Escape') {
                                                event.currentTarget.querySelector('button')?.focus()
                                                setSortMenu(undefined)
                                            }
                                        }}>
                                            <button type="button" className="knowledge-sort" data-testid="knowledge-sort"
                                                aria-expanded={sortMenu === row.id} title={t('拖动排序')}
                                                aria-label={t('排序') + ' · ' + row.title} disabled={busy || list.rows.length < 2}
                                                draggable={!busy && list.rows.length > 1}
                                                onDragStart={event => {
                                                    dragging.current = index
                                                    event.dataTransfer.effectAllowed = 'move'
                                                    event.dataTransfer.setData('text/plain', String(row.id))
                                                }}
                                                onDragEnd={() => { dragging.current = null }}
                                                onClick={() => setSortMenu(sortMenu === row.id ? undefined : row.id)}>
                                                <i className="si si-menu" aria-hidden="true" />
                                            </button>
                                            {sortMenu === row.id && <>
                                                <button className="ant-btn px-2" type="button" data-testid="knowledge-up"
                                                    disabled={busy || !index} aria-label={labels.moveUp}
                                                    onClick={() => move(index, index - 1)}>↑</button>
                                                <button className="ant-btn px-2" type="button" data-testid="knowledge-down"
                                                    disabled={busy || index === list.rows.length - 1} aria-label={labels.moveDown}
                                                    onClick={() => move(index, index + 1)}>↓</button>
                                            </>}
                                        </div>
                                    </td>
                                    <td>{row.id}</td>
                                    <td><button type="button" role="switch" aria-checked={Number(row.show) === 1}
                                        aria-label={t('显示') + ' · ' + row.title} data-testid="knowledge-show" disabled={busy}
                                        className={'ant-switch ant-switch-small' + (Number(row.show) === 1 ? ' ant-switch-checked' : '')}
                                        onClick={() => change('show', { id: row.id })} /></td>
                                    <td><bdi>{row.title}</bdi></td>
                                    <td><bdi>{row.category}</bdi></td>
                                    <td className="text-right text-nowrap"><bdi dir="ltr">{timestamp(row.updated_at)}</bdi></td>
                                    <td className={fixed + ' text-nowrap'}>
                                        <button className="knowledge-link ant-btn-link" type="button" disabled={busy}
                                            data-testid="knowledge-edit" onClick={() => open({ action: 'edit', id: row.id })}>{t('编辑')}</button>
                                        <span className="ant-divider ant-divider-vertical" aria-hidden="true" />
                                        <button className="knowledge-link ant-btn-link" type="button" disabled={busy}
                                            data-testid="knowledge-delete" onClick={() => open({ action: 'drop', row })}>{t('删除')}</button>
                                    </td>
                                </tr>)}
                            </tbody>
                        </table>
                    </div>
                </div>
                {!list.rows.length && <div className="ant-table-placeholder" role="status">
                    <div className="ant-empty ant-empty-normal">
                        <div className="ant-empty-image" aria-hidden="true">
                            <svg viewBox="0 0 64 40" width="64" fill="none">
                                <ellipse cx="32" cy="33" rx="31" ry="7" fill="currentColor" opacity=".15" />
                                <path d="M10 14 20 2Q21 1 24 1H40Q43 1 44 2L54 14V31Q54 35 50 35H14Q10 35 10 31Z"
                                    stroke="currentColor" fill="white" />
                                <path d="M10 14H20Q22 14 23 17T27 20H37Q40 20 41 17T44 14H54" stroke="currentColor" />
                            </svg>
                        </div>
                        <p className="ant-empty-description">{t('暂无数据')}</p>
                    </div>
                </div>}
            </div>}
        </div>
        {panel?.action === 'edit' && list && <ArticleDrawer id={panel.id} categories={list.categories}
            busy={busy} feedback={feedback} close={() => open()} save={fields => change('save', fields)} />}
        {panel?.action === 'drop' && <AdminModal kind="confirm" title={t('警告')} busy={busy} disabled={busy}
            danger feedback={feedback} submit={t('确定')} onClose={() => open()} onSubmit={() => change('drop', { id: panel.row.id })}>
            <p>{t('确定要删除该条项目吗？')}</p>
            <strong><bdi>{panel.row.title}</bdi></strong>
        </AdminModal>}
    </div>
}
