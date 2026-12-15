import { useSyncExternalStore } from 'react'
import { previewLabels } from '../../locales/preview'
import { priceColumns, type PlanData, type PlanState } from './planApi'

function subscribeToHash(callback: () => void) {
    window.addEventListener('hashchange', callback)
    return () => window.removeEventListener('hashchange', callback)
}

function managementUrl() {
    const url = new URL(window.location.href)
    url.searchParams.set('ui', 'legacy')
    return url.href
}

export function Plans({ state }: { state: PlanState }) {
    const { t } = window.adminI18n
    const labels = previewLabels()
    const href = useSyncExternalStore(subscribeToHash, managementUrl)

    return (
        <div className="block block-rounded">
            <div className="bg-white">
                <div className="plan-toolbar">
                    <a className="ant-btn text-dark" href={href} data-testid="exit-preview">
                        {labels.managePlans}
                    </a>
                </div>
                {state.status === 'loading' && (
                    <div className="text-center p-4" role="status">
                        <div className="spinner-grow text-primary" aria-hidden="true" />
                        <span className="sr-only">{t('正在加载')}</span>
                    </div>
                )}
                {state.status === 'error' && (
                    <div className="text-center p-4" role="alert">
                        <p>{t('请求失败')}</p>
                        <button className="ant-btn text-dark" type="button" onClick={() => window.location.reload()}>
                            {labels.retry}
                        </button>
                    </div>
                )}
                {state.status === 'ready' && <PlanTable data={state.data} />}
            </div>
        </div>
    )
}

function PlanTable({ data }: { data: PlanData }) {
    const { t, rtl } = window.adminI18n
    const { readOnly } = previewLabels()
    const { plans, groupNames } = data
    const fixedColumn = rtl ? 'ant-table-fixed-columns-in-body' : 'plan-fixed-right'

    return (
        <div className="ant-table">
            <div className="ant-table-scroll">
                <div className="ant-table-body" role="region" aria-labelledby="plan-title" tabIndex={0}>
                    <table aria-labelledby="plan-title">
                        <thead className="ant-table-thead">
                            <tr>
                                <th scope="col">{t('排序')}</th>
                                <th scope="col">{t('销售状态')}</th>
                                <th scope="col">
                                    {t('续费 ')}
                                    <span className="fa fa-question-circle" aria-hidden="true"
                                        title={t('在订阅停止销售时，已购用户是否可以续费')} />
                                    <span className="sr-only">{t('在订阅停止销售时，已购用户是否可以续费')}</span>
                                </th>
                                <th scope="col">{t('名称')}</th>
                                <th scope="col">{t('统计')}</th>
                                <th scope="col">{t('流量')}</th>
                                <th scope="col">{t('设备数限制')}</th>
                                {Object.entries(priceColumns).map(([key, label]) => (
                                    <th key={key} scope="col">{t(label)}</th>
                                ))}
                                <th scope="col">{t('权限组')}</th>
                                <th scope="col" className={fixedColumn}>{t('操作')}</th>
                            </tr>
                        </thead>
                        <tbody className="ant-table-tbody">
                            {plans.map(plan => (
                                <tr key={plan.id} data-row-key={plan.id} className="bg-white">
                                    <td>{plan.sort ?? '-'}</td>
                                    <td>{t(plan.show ? '是' : '否')}</td>
                                    <td>{t(plan.renew ? '是' : '否')}</td>
                                    <td><bdi>{plan.name}</bdi></td>
                                    <td><i className="si si-user" aria-hidden="true" /> {plan.count}</td>
                                    <td><bdi dir="ltr">{plan.transfer} GB</bdi></td>
                                    <td>{plan.deviceLimit ?? '-'}</td>
                                    {plan.prices.map(({ key, amount }) => (
                                        <td key={key}><bdi dir="ltr">{amount === null ? '-' : (amount / 100).toFixed(2)}</bdi></td>
                                    ))}
                                    <td><bdi className="ant-tag">{groupNames.get(plan.groupId) ?? plan.groupId}</bdi></td>
                                    <td className={fixedColumn}>{readOnly}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
            {plans.length === 0 && (
                <div className="ant-table-placeholder text-dark" role="status">{t('暂无数据')}</div>
            )}
        </div>
    )
}
