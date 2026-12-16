import { useState } from 'react'
import { EmptyState } from '../../../shared/EmptyState'
import { t } from '../../i18n'
import { useSection } from '../../useSection'
import { readCurrency } from '../Dashboard/model'
import { labels, planContent } from './content'
import { formatPrice, periodLabels, readPlans } from './model'
import './plans.css'

const filters = [
  ['all', '全部'], ['cycle', '按周期'], ['traffic', '按流量'],
] as const
type Filter = typeof filters[number][0]

export function Plans() {
  const [filter, setFilter] = useState<Filter>(() =>
    filters.find(([id]) => id === history.state?.planFilter)?.[0] ?? 'all')
  const plans = useSection('user/plan/fetch', readPlans)
  const currency = useSection('user/comm/config', readCurrency)
  const failed = plans.failed || currency.failed
  const ready = plans.data && currency.data !== undefined
  const cards = plans.data?.flatMap(plan => {
    const period = plan.periods.find(({ key }) =>
      filter === 'all' || (filter === 'traffic' ? key === 'onetime_price' : key !== 'onetime_price'))
    return period || filter === 'all' ? [{ plan, period }] : []
  })

  function chooseFilter(next: Filter) {
    // Keep the tab on Back without caching the previous account's plans.
    history.replaceState({ ...history.state, planFilter: next }, '')
    setFilter(next)
  }

  return <div className="content content-full user-plans" data-testid={ready ? 'user-plans' : undefined}>
    <h2 className="font-weight-normal mb-4 m-3 mx-xl-0 mt-xl-0 mt-4">{t('选择最适合你的计划')}</h2>
    <div className="mb-3 font-size-sm mt-3 m-3 mx-xl-0">
      <span className="v2board-plan-tabs border-primary text-primary" role="group" aria-label={t('购买订阅')}>
        {filters.map(([id, label]) => <span key={id}
          className={'position-relative' + (filter === id ? ' active bg-primary' : '')}>
          <button type="button" className="stretched-link" data-testid={'plans-' + id}
            aria-pressed={filter === id} onClick={() => chooseFilter(id)}>{t(label)}</button>
        </span>)}
      </span>
    </div>
    {failed ? <div className="alert alert-danger" role="alert">
      {t('error')} <button type="button" className="btn btn-link alert-link" onClick={() => {
        if (plans.failed) plans.reload()
        if (currency.failed) currency.reload()
      }}>{t('retry')}</button>
    </div> : !ready ? <div className="spinner-grow text-primary" role="status">
      <span className="sr-only">{t('loading')}</span>
    </div> : !cards?.length ? <EmptyState label={t('empty')} /> : <div className="row">
      {cards.map(({ plan, period }) => {
        const soldOut = plan.remaining !== null && plan.remaining <= 0
        const almostSoldOut = plan.remaining !== null && plan.remaining > 0 && plan.remaining <= 5
        return <div className="col-md-12 col-xl-4" key={plan.id}>
          <div className="block block-link-pop block-rounded m-3 mx-xl-0 position-relative" data-testid={'plan-' + plan.id}>
            <div className="block-header plan">
              <h3 className="block-title"><bdi>{plan.name}</bdi></h3>
              {almostSoldOut && <span className="v2board-sold-out-tag">{labels.almostSold}</span>}
            </div>
            <div className="block-content bg-gray-light">
              <div className="py-2">
                <p className="h1 mb-2">{period ? <bdi dir="ltr">{currency.data} {formatPrice(period.price)}</bdi> : '—'}</p>
                <p className="h6 text-muted">{period ? t(periodLabels[period.key]) : labels.unavailable}</p>
              </div>
            </div>
            <div className="block-content py-3">
              {planContent(plan.content)}
              {soldOut || !period ? <button type="button" disabled className="btn btn-sm btn-alt-primary">
                {soldOut ? labels.sold : labels.unavailable}
              </button> : <a className="btn btn-sm btn-alt-primary stretched-link"
                href={'#/plan/' + plan.id + (filter === 'traffic' ? '?period=onetime_price' : '')}>
                {t('立即订阅')}<span className="sr-only"> {plan.name}</span>
              </a>}
            </div>
          </div>
        </div>
      })}
    </div>}
  </div>
}
