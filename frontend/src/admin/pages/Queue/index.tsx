import { EmptyTable } from '../../components/Records'
import { previewLabels } from '../../locales/preview'
import { getStats, getWorkload, useQueuePoll } from './data'
import './queue.css'

const metrics = [
    ['jobsPerMinute', '当前作业量'],
    ['recentJobs', '近一小时处理量'],
    ['failedJobs', '7日内报错数量'],
] as const

const queueLabels = new Map([
    ['order_handle', '订单队列'],
    ['send_email', '邮件队列'],
    ['send_email_mass', '邮件群发队列'],
    ['send_telegram', 'Telegram消息队列'],
    ['stat', '统计队列'],
    ['traffic_fetch', '流量消费队列'],
])

function feedback(id: string, title: string, section: ReturnType<typeof useQueuePoll>) {
    const { t } = window.adminI18n
    return section.failed ? <div className="text-center p-4" role="alert">
        <p>{title} · {t('请求失败')}</p>
        <button className="ant-btn text-dark" type="button" data-testid={id + '-retry'}
            onClick={section.retry}>{previewLabels().retry}</button>
    </div> : <div className="text-center p-4" role="status">
        <div className="spinner-grow text-primary" aria-hidden="true" />
        <span className="sr-only">{title} {t('正在加载')}</span>
    </div>
}

export function Queue() {
    const { t, rtl } = window.adminI18n
    const overview = useQueuePoll(getStats)
    const details = useQueuePoll(getWorkload)
    const stats = overview.data
    const rows = details.data
    const cell = 'col-lg-6 col-xl-3 p-4 border-bottom '

    return <>
        <div className="block block-rounded" data-testid="queue-stats">
            <div className="block-header block-header-default">
                <h3 className="block-title">{t('总览')}</h3>
            </div>
            <div className="block-content p-0">
                {!stats ? feedback('queue-stats', t('总览'), overview) : <div className="row no-gutters">
                    {metrics.map(([field, label]) =>
                        <div key={field} className={cell + (rtl ? 'border-left' : 'border-right')}>
                            <div>{t(label)}</div>
                            <div className="mt-4 font-size-h3">{stats[field]}</div>
                        </div>)}
                    <div className={cell + 'overflow-hidden'}>
                        <div>{t('状态')}</div>
                        <div className="mt-4 font-size-h3" data-testid="queue-status" aria-live="polite">
                            {t(stats.status ? '运行中' : '未启动')}
                        </div>
                        <i aria-hidden="true" className={'position-absolute queue-status-icon si ' +
                            (stats.status ? 'si-check text-success' : 'si-close text-danger')} />
                    </div>
                </div>}
            </div>
        </div>
        <div className="block block-rounded" data-testid="queue-workload">
            <div className="block-header block-header-default">
                <h3 className="block-title" id="queue-details">{t('当前作业详情')}</h3>
            </div>
            <div className="block-content p-0">
                {!rows ? feedback('queue-workload', t('当前作业详情'), details) : <div className="ant-table">
                    <div className="ant-table-body overflow-auto" role="region" aria-labelledby="queue-details" tabIndex={0}>
                        <table aria-labelledby="queue-details" data-testid="queue-table">
                            <thead className="ant-table-thead"><tr>
                                <th scope="col">{t('队列名称')}</th>
                                <th scope="col">{t('作业量')}</th>
                                <th scope="col">{t('任务量')}</th>
                                <th scope="col" className="text-right">{t('占用时间')}</th>
                            </tr></thead>
                            <tbody className="ant-table-tbody">
                                {rows.map(row => {
                                    const label = queueLabels.get(row.name)
                                    return <tr key={row.name} data-row-key={row.name}>
                                        <td><bdi>{label ? t(label) : row.name}</bdi></td>
                                        <td>{row.processes}</td>
                                        <td>{row.length}</td>
                                        <td className="text-right"><bdi dir="ltr">{row.wait}s</bdi></td>
                                    </tr>
                                })}
                            </tbody>
                        </table>
                    </div>
                    {!rows.length && <EmptyTable />}
                </div>}
            </div>
        </div>
    </>
}
