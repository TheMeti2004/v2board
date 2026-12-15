import { tr } from '../../api'
import { goFiltered, type Filter } from '../../components/Records'
import { previewLabels } from '../../locales/preview'
import { OrderChart, RankChart } from './Charts'
import { currency, orders, overview, queueRunning, rankings, useSection } from './data'
import './dashboard.css'

const pending: Filter[] = [
    { key: 'status', condition: '=', value: '3' },
    { key: 'commission_status', condition: '=', value: '0' },
    { key: 'commission_balance', condition: '>', value: '0' },
]
const shortcuts = [
    ['#/config/system', 'equalizer', '系统设置'],
    ['#/order', 'list', '订单管理'],
    ['#/plan', 'bag', '订阅管理'],
    ['#/user', 'users', '用户管理'],
] as const

function SectionStatus({ section, label }: { section: ReturnType<typeof useSection>, label: string }) {
    const { t } = window.adminI18n
    return section.failed ? <div className="text-center p-4 bg-white" role="alert">
        <p>{label} · {t('请求失败')}</p>
        <button className="ant-btn text-dark" type="button" onClick={section.retry}>{previewLabels().retry}</button>
    </div> : <div className="text-center p-4 bg-white" role="status">
        <div className="spinner-grow text-primary" aria-hidden="true" />
        <span className="sr-only">{label} {t('正在加载')}</span>
    </div>
}

function Shortcuts() {
    return <div className="mb-0 block border-bottom js-classic-nav d-none d-sm-block">
        <div className="block-content block-content-full">
            <div className="row no-gutters border">
                {shortcuts.map(([href, icon, key]) => <div key={href} className="col-sm-6 col-xl-3">
                    <a className="block block-bordered block-link-pop text-center mb-0" href={href}>
                        <div className="block-content block-content-full text-center">
                            <i className={`fa-2x si si-${icon} text-primary d-none d-sm-inline-block mb-3`} aria-hidden="true" />
                            <div className="font-w600 text-uppercase">{window.adminI18n.t(key)}</div>
                        </div>
                    </a>
                </div>)}
            </div>
        </div>
    </div>
}

type Summary = Awaited<ReturnType<typeof overview>>

function Stats({ stats, unit }: { stats: Summary, unit?: string }) {
    const { t } = window.adminI18n
    const inset = 'pr-4 pr-sm-5 pl-0 pl-sm-3'
    const number = 'display-4 text-black font-w300 mb-2'
    const monthly = [
        ['本月收入', stats.month],
        ['上月收入', stats.lastMonth],
        ['上月佣金支出', stats.lastPayout],
        ['本月新增用户', stats.newUsers],
    ] as const
    return <>
        <div className="col-lg-12">
            <div className="block border-bottom mb-0 v2board-stats-bar" tabIndex={0}>
                <div className="block-content">
                    <div className="d-flex align-items-center">
                        <div className={inset}>
                            <i className="fa fa-users fa-2x text-gray-light float-right" aria-hidden="true" />
                            <div className="text-muted mb-1 dashboard-stat-label">{t('在线人数')}</div>
                            <div className={number}>{stats.online}</div>
                        </div>
                        <div className={inset}>
                            <i className="fa fa-chart-line fa-2x text-gray-light float-right" aria-hidden="true" />
                            <p className="text-muted w-75 mb-1">{t('今日收入')}</p>
                            <p className={number}><bdi dir="ltr">{stats.today}<span className="font-size-h5 font-w600 text-muted">{unit}</span></bdi></p>
                        </div>
                        <div className={inset}>
                            <i className="fa fa-user fa-2x text-gray-light float-right" aria-hidden="true" />
                            <div className="text-muted mb-1 dashboard-stat-label">{t('实时注册')}</div>
                            <div className={number}>{stats.registrations}</div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
        <div className="col-lg-12">
            <div className="block border-bottom mb-0 v2board-stats-bar" tabIndex={0}>
                <div className="block-content block-content-full">
                    <div className="d-flex align-items-center">
                        {monthly.map(([label, value], index) =>
                            <div key={label} className={index === 0 ? inset : 'px-4 px-sm-5 border-start'}>
                                <p className="fs-3 text-dark mb-0"><bdi dir="ltr">{value}{typeof value === 'string' && unit && ' ' + unit}</bdi></p>
                                <p className="text-muted mb-0">{t(label)}</p>
                            </div>)}
                    </div>
                </div>
            </div>
        </div>
    </>
}

function Ranking({ rank, first }: { rank: typeof rankings[number], first: boolean }) {
    const result = useSection(rank.load)
    const label = window.adminI18n.t(rank.title)
    return <div className={first ? 'col-lg-6 pr-xl-1' : 'col-lg-6'}>
        <div className="block border-bottom">
            <div className="block-header block-header-default"><h3 className="block-title">{label}</h3></div>
            <div className="block-content">
                <div id={rank.id} className="px-sm-3 pt-sm-3 py-3 clearfix dashboard-chart">
                    {result.data ? <RankChart rows={result.data} label={label} /> :
                        <SectionStatus section={result} label={label} />}
                </div>
            </div>
        </div>
    </div>
}

export function Dashboard() {
    const { t } = window.adminI18n
    const queue = useSection(queueRunning)
    const totals = useSection(overview)
    const unit = useSection(currency)
    const history = useSection(orders)
    const stats = totals.data
    return <>
        {queue.failed && <SectionStatus section={queue} label={t('队列监控')} />}
        {queue.data === false && <div className="row no-gutters"><div className="col-lg-12">
            <div className="alert alert-danger" role="alert">
                <p className="mb-0">{t('当前队列服务运行异常，可能会导致业务无法使用。')}</p>
            </div>
        </div></div>}
        {stats && stats.tickets > 0 && <div className="alert alert-danger" role="alert">
            <p className="mb-0">{t('有 ')}{stats.tickets}{t(' 条工单等待处理 ')}
                <a className="alert-link" href="#/ticket?status=0&reply_status=0">{t('立即处理')}</a>
            </p>
        </div>}
        {stats && stats.commissions > 0 && <div className="alert alert-danger" role="alert">
            <p className="mb-0">{t('有 ')}{stats.commissions}{t(' 笔佣金等待确认 ')}
                <a className="alert-link" data-testid="dashboard-commission" href="#/order" onClick={event => {
                    event.preventDefault()
                    goFiltered('/order', pending)
                }}>{t('立即处理')}</a>
            </p>
        </div>}
        <Shortcuts />
        {unit.failed && <SectionStatus section={unit} label={tr('Currency', 'واحد پول', '货币')} />}
        <div className="row no-gutters">
            {stats ? <Stats stats={stats} unit={unit.data} /> :
                <div className="col-lg-12"><SectionStatus section={totals} label={t('仪表盘')} /></div>}
            <div className="col-lg-12">
                <div className="block border-bottom mb-0">
                    <div className="px-sm-3 pt-sm-3 py-3 clearfix dashboard-chart" id="orderChart">
                        {history.data ? <OrderChart data={history.data} currency={unit.data} /> :
                            <SectionStatus section={history} label={t('订单管理')} />}
                    </div>
                </div>
            </div>
        </div>
        <div className="row mt-xl-3 dashboard-rankings">
            {rankings.map((rank, index) => <Ranking key={rank.id} rank={rank} first={index % 2 === 0} />)}
        </div>
    </>
}
