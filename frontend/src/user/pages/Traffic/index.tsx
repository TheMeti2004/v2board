import { useEffect, useRef } from 'react'
import { bytes, dateText } from '../../format'
import { EmptyState } from '../../../shared/EmptyState'
import { rtl, t } from '../../i18n'
import { useSection } from '../../useSection'
import './traffic.css'

function numeric(value: unknown) {
  if ((typeof value !== 'number' && typeof value !== 'string') || !String(value).trim() ||
      !Number.isFinite(Number(value))) throw Error('Invalid traffic value')
  return Number(value)
}

function readTraffic(value: unknown) {
  if (!Array.isArray(value)) throw Error('Invalid traffic log')
  return value.map(item => {
    if (!item || typeof item !== 'object') throw Error('Invalid traffic row')
    const { u, d, record_at, server_rate } = item as Record<string, unknown>
    const upload = Math.trunc(numeric(u))
    const download = Math.trunc(numeric(d))
    const rate = numeric(server_rate)
    const total = (upload + download) * rate
    if (!Number.isFinite(total)) throw Error('Invalid traffic total')
    // The old table tests the raw rate for these two columns (0 and "0.00" differ).
    return {
      date: record_at ? dateText(numeric(record_at), '/', 'report') : '-',
      upload: server_rate ? bytes(upload) : '0',
      download: server_rate ? bytes(download) : '0',
      rate: rate ? rate.toFixed(2) + ' x' : '-',
      total: bytes(total),
    }
  })
}

export function Traffic() {
  const { data, failed, reload } = useSection('user/stat/getTrafficLog', readTraffic)
  const loading = !data && !failed
  const trigger = useRef<HTMLButtonElement>(null)
  const tooltip = useRef<HTMLDivElement>(null)
  const formula = t('公式：(实际上行 + 实际下行) x 扣费倍率 = 扣除流量')

  function showFormula(button: HTMLButtonElement) {
    const tip = tooltip.current
    if (!tip?.showPopover) {
      button.title = formula
      return
    }
    if (!tip.matches(':popover-open')) tip.showPopover()
    positionFormula(button, tip)
  }

  function positionFormula(button: HTMLButtonElement, tip: HTMLDivElement) {
    const rect = button.getBoundingClientRect()
    const left = rtl ? rect.left : rect.right - tip.offsetWidth
    tip.style.left = Math.max(0, Math.min(left, document.documentElement.clientWidth - tip.offsetWidth)) + 'px'
    tip.style.top = Math.max(0, rect.top - tip.offsetHeight) + 'px'
  }

  function hideFormula() { tooltip.current?.hidePopover?.() }

  useEffect(() => {
    function updateFormula() {
      const tip = tooltip.current
      const button = trigger.current
      // Focus can itself scroll the table. Never reopen a dismissed popover.
      if (!tip?.showPopover || !tip.matches(':popover-open')) return
      if (!button || document.activeElement !== button) return hideFormula()
      const rect = button.getBoundingClientRect()
      if (rect.bottom <= 0 || rect.top >= window.innerHeight ||
          rect.right <= 0 || rect.left >= window.innerWidth) return hideFormula()
      positionFormula(button, tip)
    }
    window.addEventListener('scroll', updateFormula, true)
    window.addEventListener('resize', updateFormula)
    return () => {
      window.removeEventListener('scroll', updateFormula, true)
      window.removeEventListener('resize', updateFormula)
    }
  }, [])

  return <div className="content content-full user-traffic" data-testid={data ? 'user-traffic' : undefined}>
    <div className={'block block-rounded' + (loading ? ' block-mode-loading' : '')} aria-busy={loading}>
      <div className="bg-white">
        <div className="row p-3">
          <div className="col-lg-12">
            <div className="alert alert-info mb-0" role="alert">
              <p className="mb-0">{t('流量明细仅保留近月数据以供查询。')}</p>
            </div>
          </div>
        </div>
        {failed ? <div className="alert alert-danger" role="alert">
          {t('error')} <button type="button" className="btn btn-link alert-link" onClick={reload}>{t('retry')}</button>
        </div> : <div className="ant-table">
          <div className="ant-table-scroll">
            <div className="ant-table-body overflow-auto" role="region" aria-label={t('流量明细')} tabIndex={loading ? -1 : 0}>
              <table aria-label={t('流量明细')}>
                <thead className="ant-table-thead">
                  <tr>
                    <th scope="col">{t('记录时间')}</th>
                    <th scope="col">{t('实际上行')}</th>
                    <th scope="col">{t('实际下行')}</th>
                    <th scope="col" className="text-center">{t('扣费倍率')}</th>
                    <th scope="col" onMouseLeave={() => {
                      if (document.activeElement !== trigger.current) hideFormula()
                    }}>
                      <button ref={trigger} type="button" disabled={loading} aria-describedby="traffic-formula"
                        onFocus={event => showFormula(event.currentTarget)} onBlur={hideFormula}
                        onMouseEnter={event => showFormula(event.currentTarget)}
                        onClick={event => showFormula(event.currentTarget)}>
                        {t('合计')} <i className="far fa-question-circle" aria-hidden="true" />
                      </button>
                      <div ref={tooltip} id="traffic-formula" role="tooltip" popover="auto"
                        className={'ant-tooltip ant-tooltip-placement-' + (rtl ? 'topLeft' : 'topRight')}>
                        <div className="ant-tooltip-arrow" />
                        <div className="ant-tooltip-inner">{formula}</div>
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody className="ant-table-tbody">
                  {data?.map((row, index) => <tr key={index} className="ant-table-row bg-white">
                    <td><bdi dir="ltr">{row.date}</bdi></td>
                    <td><bdi dir="ltr">{row.upload}</bdi></td>
                    <td><bdi dir="ltr">{row.download}</bdi></td>
                    <td className="text-center"><span dir="ltr" className="ant-tag">{row.rate}</span></td>
                    <td><bdi dir="ltr">{row.total}</bdi></td>
                  </tr>)}
                </tbody>
              </table>
            </div>
          </div>
          {loading && <span className="sr-only" role="status">{t('loading')}</span>}
          {data?.length === 0 && <EmptyState label={t('empty')} />}
        </div>}
      </div>
    </div>
  </div>
}
