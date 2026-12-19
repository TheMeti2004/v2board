import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { showModal } from '../../../shared/dialog'
import { EmptyState } from '../../../shared/EmptyState'
import { get } from '../../api'
import { dateText } from '../../format'
import { locale, rtl, t } from '../../i18n'
import { useSection } from '../../useSection'
import { articleBody } from './content'
import './knowledge.css'

const endpoint = 'user/knowledge/fetch?language=' + locale
const searchDelay = 300

function readCategories(value: unknown) {
  // Laravel can serialize an empty result or consecutive numeric categories as an array.
  if (!value || typeof value !== 'object') throw Error('Invalid knowledge list')
  return Object.entries(value).map(([category, entries]) => {
    if (!Array.isArray(entries)) throw Error('Invalid category')
    const articles = entries.map(entry => {
      if (!entry || typeof entry !== 'object') throw Error('Invalid article')
      const { id, title, updated_at } = entry as Record<string, unknown>
      if ((typeof id !== 'number' && typeof id !== 'string') || !/^[1-9]\d*$/.test(String(id)) ||
          typeof title !== 'string' || typeof updated_at !== 'number') throw Error('Invalid article')
      const date = dateText(updated_at, '/')
      return { id: String(id), title, date: rtl ? '\u2066' + date + '\u2069' : date }
    })
    return { category, articles }
  }).filter(group => group.articles.length)
}

function readArticle(value: unknown, selected: string) {
  if (!value || typeof value !== 'object') throw Error('Invalid article')
  const { id, language, title, body } = value as Record<string, unknown>
  if ((typeof id !== 'number' && typeof id !== 'string') || String(id) !== selected ||
      language !== locale || typeof title !== 'string' || typeof body !== 'string') throw Error('Invalid article')
  return { title, content: articleBody(body) }
}

function readError(retry: () => void) {
  return <div className="alert alert-danger" role="alert">
    {t('error')} <button type="button" className="btn btn-link alert-link" onClick={retry}>{t('retry')}</button>
  </div>
}

export function Knowledge() {
  const [query, setQuery] = useState('')
  const [keyword, setKeyword] = useState('')
  const path = endpoint + (keyword ? '&' + new URLSearchParams({ keyword }) : '')
  const { data, failed, reload } = useSection(path, readCategories)
  const emptyLabel = window.panelPreferences?.language() ? (keyword ? '未找到匹配文章' : '当前语言暂无文章') : 'empty'
  const [id, setId] = useState(() => new URLSearchParams(location.hash.split('?')[1]).get('id'))
  // The detail endpoint looks up IDs across languages. Only open a row in this locale's list.
  const selected = id && data?.flatMap(group => group.articles).find(row => row.id === id)
  const [article, setArticle] = useState<ReturnType<typeof readArticle> | null>()
  const [attempt, setAttempt] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const opener = useRef<HTMLAnchorElement>(null)

  function search() {
    if (query === keyword) return
    setKeyword(query)
    setId(null)
    reload()
  }

  useEffect(() => {
    if (selected || query === keyword) return
    const timer = window.setTimeout(search, searchDelay)
    return () => window.clearTimeout(timer)
  }, [query, keyword, selected])

  useLayoutEffect(() => {
    const element = dialog.current
    if (!element) return
    return showModal(element)
  }, [selected])

  useEffect(() => {
    if (!selected) return
    const controller = new AbortController()
    const { signal } = controller
    get<unknown>(endpoint + '&id=' + selected.id, signal).then(value => {
      if (!signal.aborted) setArticle(readArticle(value, selected.id))
    }).catch(() => { if (!signal.aborted) setArticle(null) })
    return () => controller.abort()
  }, [selected, attempt])

  function close() {
    dialog.current?.close()
    opener.current?.focus()
    setId(null)
    setArticle(undefined)
  }

  return <div className="content content-full user-knowledge" data-testid={data ? 'user-knowledge' : undefined}>
    <form className="v2board-knowledge-search-bar" role="search" onSubmit={event => {
      event.preventDefault()
      search()
    }}>
      <span className="ant-input-group-wrapper ant-input-group-wrapper-lg ant-input-search mb-3">
        <span className="ant-input-wrapper ant-input-group">
          <input type="search" aria-label={t('搜索文档')} placeholder={t('搜索文档')} data-testid="knowledge-search"
            className={'ant-input ant-input-lg ' + (rtl ? 'rounded-right border-left-0' : 'rounded-left border-right-0')}
            value={query} onChange={event => setQuery(event.target.value)} />
          <span className="ant-input-group-addon border-0 p-0">
            <button type="submit" aria-label={t('搜索文档')}
              className={'ant-btn ant-btn-primary ant-btn-lg ant-input-search-button ' + (rtl ? 'rounded-left' : 'rounded-right')}>
              <i className="si si-magnifier" aria-hidden="true" />
            </button>
          </span>
        </span>
      </span>
    </form>
    {failed ? readError(reload) : !data ? <div className="spinner-grow text-primary" role="status">
      <span className="sr-only">{t('loading')}</span>
    </div> : !data.length ? <EmptyState label={t(emptyLabel)} /> : data.map(({ category, articles }) =>
      <div key={category} className="row mb-3 mb-md-0"><div className="col-md-12">
        <div className="block block-rounded">
          <div className="block-header block-header-default"><h3 className="block-title"><bdi>{category}</bdi></h3></div>
          <div className="list-group">
            {articles.map(row => <a key={row.id} href={'#/knowledge?id=' + row.id} role="button" ref={selected === row ? opener : null}
              className="list-group-item list-group-item-action rounded-0 border-top-0 border-left-0 border-right-0"
              aria-haspopup="dialog" data-testid="knowledge-open" onClick={event => {
                if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
                event.preventDefault()
                setId(row.id)
              }} onKeyDown={event => {
                if (event.key === ' ') { event.preventDefault(); setId(row.id) }
              }}>
              <h5 className="font-size-base mb-1"><bdi>{row.title}</bdi></h5>
              <small>{t('最后更新: {date}', { date: row.date })}</small>
            </a>)}
          </div>
        </div>
      </div></div>)}
    {selected && <dialog ref={dialog} className={'ant-drawer ant-drawer-open ant-drawer-' + (rtl ? 'left' : 'right')}
      aria-labelledby="knowledge-title" onCancel={event => { event.preventDefault(); close() }}>
      <div className="ant-drawer-mask" aria-hidden="true" onClick={close} />
      <div className="ant-drawer-content-wrapper">
        <div className="ant-drawer-content">
          <div className="ant-drawer-header">
            <h3 id="knowledge-title" className="ant-drawer-title"><bdi>{article?.title ?? selected.title}</bdi></h3>
            <button type="button" className="ant-drawer-close" aria-label={t('关闭')} onClick={close} data-testid="knowledge-close">
              <i className="si si-close" aria-hidden="true" />
            </button>
          </div>
          <div className="ant-drawer-body" aria-busy={article === undefined}>
            {article === null ? readError(() => { setArticle(undefined); setAttempt(previous => previous + 1) }) :
              !article ? <div className="spinner-border spinner-border-sm" role="status">
                <span className="sr-only">{t('loading')}</span>
              </div> : <article className="custom-html-style" lang={locale} data-testid="knowledge-article">
                {article.content}
              </article>}
          </div>
        </div>
      </div>
    </dialog>}
  </div>
}
