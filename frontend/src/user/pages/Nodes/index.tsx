import { useEffect, useState } from 'react'
import { get, userError } from '../../api'
import { locale, t } from '../../i18n'
import './nodes.css'

const statusLabels = {
  'en-US': ['Offline', 'Online'], 'ru-RU': ['Не в сети', 'В сети'], 'fa-IR': ['آفلاین', 'آنلاین'],
  'ja-JP': ['オフライン', 'オンライン'], 'ko-KR': ['오프라인', '온라인'],
  'vi-VN': ['Ngoại tuyến', 'Trực tuyến'], 'zh-CN': ['离线', '在线'], 'zh-TW': ['離線', '在線'],
} as const

function readNode(value: unknown) {
  if (!value || typeof value !== 'object') throw Error('Invalid node')
  const { name, is_online, rate, tags } = value as Record<string, unknown>
  const online = is_online === 1 || is_online === '1' || is_online === true
  const offline = is_online === 0 || is_online === '0' || is_online === false
  if (typeof name !== 'string' || (!online && !offline) ||
      (typeof rate !== 'number' && typeof rate !== 'string') || !String(rate).trim() ||
      !Number.isFinite(Number(rate)) || (tags != null && !Array.isArray(tags))) throw Error('Invalid node')
  // Keep only the public table fields. The response can also include connection details.
  return {
    name, online, status: statusLabels[locale][online ? 1 : 0], rate,
    tags: tags?.filter((tag): tag is string | number => typeof tag === 'string' || typeof tag === 'number'),
  }
}

async function loadNodes(signal: AbortSignal) {
  const [subscription, servers] = await Promise.all([
    get<{ plan_id: unknown }>('user/getSubscribe', signal),
    get<unknown>('user/server/fetch', signal),
  ])
  const id = subscription?.plan_id
  if (id !== null && (typeof id !== 'number' && typeof id !== 'string' || !/^\d+$/.test(String(id)))) {
    throw Error('Invalid subscription')
  }
  if (!Array.isArray(servers)) throw Error('Invalid node list')
  return { planId: Number(id) ? id : null, rows: servers.map(readNode) }
}

function columnHelp(label: string, description: string) {
  const id = 'node-help-' + label
  function show(button: HTMLButtonElement) {
    const tip = document.getElementById(id)
    if (!tip?.showPopover) {
      button.title = t(description)
      return
    }
    if (!tip.matches(':popover-open')) tip.showPopover()
    const rect = button.getBoundingClientRect()
    const left = rect.left + (rect.width - tip.offsetWidth) / 2
    tip.style.left = Math.max(0, Math.min(left, document.documentElement.clientWidth - tip.offsetWidth)) + 'px'
    tip.style.top = Math.max(0, rect.top - tip.offsetHeight) + 'px'
  }
  function hide() { document.getElementById(id)?.hidePopover?.() }
  return <th scope="col" className="text-center" onMouseLeave={hide}>
    <button type="button" className="user-node-help" aria-describedby={id}
      onMouseEnter={event => show(event.currentTarget)} onFocus={event => show(event.currentTarget)}
      onClick={event => show(event.currentTarget)} onBlur={hide}>
      {t(label)} <i className="far fa-question-circle" aria-hidden="true" />
    </button>
    <div id={id} role="tooltip" popover="auto" className="ant-tooltip ant-tooltip-placement-top">
      <div className="ant-tooltip-arrow" />
      <div className="ant-tooltip-inner">{t(description)}</div>
    </div>
  </th>
}

export function Nodes() {
  const [list, setList] = useState<Awaited<ReturnType<typeof loadNodes>>>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!list?.rows.length || !('showPopover' in HTMLElement.prototype)) return
    function dismissHelp() {
      document.querySelector<HTMLElement>('.user-nodes .ant-tooltip:popover-open')?.hidePopover()
    }
    window.addEventListener('scroll', dismissHelp, true)
    window.addEventListener('resize', dismissHelp)
    return () => {
      window.removeEventListener('scroll', dismissHelp, true)
      window.removeEventListener('resize', dismissHelp)
    }
  }, [list])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    loadNodes(signal).then(data => {
      if (!signal.aborted) setList(data)
    }).catch(reason => {
      if (!signal.aborted) setError(userError(reason))
    })
    return () => controller.abort()
  }, [attempt])

  return <div className="content content-full user-nodes">
    <div className="row mb-3 mb-md-0">
      <div className="col-md-12" data-testid={list ? 'user-nodes' : undefined}>
        {error ? <div className="alert alert-danger" role="alert">
          {error}
          <button type="button" className="btn btn-link" onClick={() => {
            setError('')
            setAttempt(previous => previous + 1)
          }}>{t('retry')}</button>
        </div> : !list ? <div className="spinner-grow text-primary" role="status">
          <span className="sr-only">{t('loading')}</span>
        </div> : list.rows.length === 0 ? <div className="alert alert-dark" role="alert">
          <p className="mb-0">
            {t('没有可用节点，如果您未订阅或已过期请')}{' '}
            <a className="alert-link" href={list.planId ? '#/plan/' + list.planId : '#/plan'}>
              {locale === 'fa-IR' ? t(list.planId ? 'renewNow' : 'subscribeNow') : t(list.planId ? '续费' : '订阅')}
            </a>{/^(zh|ja)-/.test(locale) ? '。' : '.'}
          </p>
        </div> : <div className="block block-rounded js-appear-enabled">
          <div className="block-content p-0">
            <div className="ant-table">
              <div className="ant-table-scroll">
                <div className="ant-table-body overflow-auto" role="region" aria-label={t('节点状态')} tabIndex={0}>
                  <table aria-label={t('节点状态')}>
                    <thead className="ant-table-thead">
                      <tr>
                        <th scope="col">{t('名称')}</th>
                        {columnHelp('状态', '节点五分钟内节点在线情况')}
                        {columnHelp('倍率', '使用的流量将乘以倍率进行扣除')}
                        <th scope="col">{t('标签')}</th>
                      </tr>
                    </thead>
                    <tbody className="ant-table-tbody">
                      {list.rows.map((row, index) => <tr key={index} className="ant-table-row">
                        <td><bdi>{row.name}</bdi></td>
                        <td className="text-center">
                          <span className="ant-badge ant-badge-status" role="img" aria-label={row.status} title={row.status}>
                            <span className={'ant-badge-status-dot ant-badge-status-' + (row.online ? 'processing' : 'error')} />
                          </span>
                        </td>
                        <td className="text-center"><span dir="ltr" className="ant-tag user-node-rate">{row.rate} x</span></td>
                        <td>{row.tags?.map((tag, tagIndex) => <span className="ant-tag" key={tagIndex}>
                          <bdi>{tag}</bdi>
                        </span>) ?? '-'}</td>
                      </tr>)}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>}
      </div>
    </div>
  </div>
}
