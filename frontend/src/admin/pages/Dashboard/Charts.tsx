import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { orders, rankings } from './data'
import { tr } from '../../api'

const colors = ['text-primary', 'text-success', 'text-warning', 'text-danger', 'text-info']

function scale(max: number) {
    if (max <= 0) return { limit: 1, ticks: [0, .2, .4, .6, .8, 1] }
    const power = 10 ** Math.floor(Math.log10(max / 6))
    const step = ([1, 2, 2.5, 5, 10].find(n => n * power >= max / 6) ?? 10) * power
    const count = Math.ceil(max / step)
    return { limit: step * count, ticks: Array.from({ length: count + 1 }, (_, i) => Number((step * i).toPrecision(8))) }
}

function usePlot(length: number) {
    const ref = useRef<HTMLDivElement>(null)
    const [size, setSize] = useState({ width: 0, height: 0 })
    const [index, select] = useState<number | null>(null)
    useLayoutEffect(() => {
        const plot = ref.current
        if (!plot) return
        const observer = new ResizeObserver(([entry]) => {
            if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
        })
        observer.observe(plot)
        return () => observer.disconnect()
    }, [])
    const clamp = (n: number) => select(Math.min(length - 1, Math.max(0, n)))
    const events = {
        tabIndex: 0,
        onFocus: () => select(0),
        onBlur: () => select(null),
        onPointerLeave: () => select(null),
        onKeyDown(event: KeyboardEvent) {
            switch (event.key) {
                case 'ArrowDown': case 'ArrowRight': clamp((index ?? 0) + 1); break
                case 'ArrowUp': case 'ArrowLeft': clamp((index ?? 0) - 1); break
                case 'Escape': select(null); break
                default: return
            }
            event.preventDefault()
        },
    }
    return { ref, ...size, events, index, clamp }
}

function Empty() {
    return <p className="text-muted text-center my-auto">{window.adminI18n.t('暂无数据')}</p>
}

function smooth(points: [number, number][]) {
    return points.map(([x, y], i) => {
        const prev = points[i - 1]
        if (!prev) return `M${x},${y}`
        const middle = (prev[0] + x) / 2
        return `C${middle},${prev[1]} ${middle},${y} ${x},${y}`
    }).join(' ')
}

type OrderData = Awaited<ReturnType<typeof orders>>

export function OrderChart({ data, currency }: { data: OrderData, currency?: string }) {
    const { dates, series } = data
    const { t } = window.adminI18n
    const [hidden, setHidden] = useState<string[]>([])
    const { ref, width, height, index, clamp, events } = usePlot(dates.length)
    if (!dates.length) return <Empty />
    const visible = series.map(([type, values], i) => ({ type, values, color: colors[i % colors.length] }))
        .filter(row => !hidden.includes(row.type))
    const { limit, ticks } = scale(Math.max(0, ...visible.flatMap(row => [...row.values.values()])))
    const left = Math.max(32, ...ticks.map(n => String(n).length * 8 + 12))
    const right = width - 20
    const bottom = height - 31
    const spacing = (right - left) / Math.max(1, dates.length - 1)
    const x = (n: number) => dates.length === 1 ? (right + left) / 2 : left + n * spacing
    const y = (value: number) => bottom - (bottom - 36) * value / limit
    const interval = Math.ceil(48 / Math.max(1, spacing))
    const date = index === null ? undefined : dates[index]
    return <>
        <div className="dashboard-legend d-flex flex-wrap">
            {series.map(([type], i) => <button key={type} type="button" className="border-0 bg-transparent text-dark p-0"
                aria-pressed={!hidden.includes(type)}
                onClick={() => setHidden(hidden.includes(type) ? hidden.filter(s => s !== type) : [...hidden, type])}>
                <svg width="26" height="16" className={colors[i % colors.length]} aria-hidden="true">
                    <path d="M1 8H25" stroke="currentColor" strokeWidth="2" />
                    <circle cx="13" cy="8" r="5.5" stroke="currentColor" strokeWidth="2" fill="white" />
                </svg> {t(type)}
            </button>)}
        </div>
        <div className="dashboard-plot" ref={ref} {...events} role="group"
            aria-label={tr('Orders by date', 'سفارش‌ها به تفکیک تاریخ', '每日订单')}
            onPointerMove={event => clamp(Math.round((event.clientX - event.currentTarget.getBoundingClientRect().left - left) / spacing))}>
            <svg width="100%" height="100%" aria-hidden="true">
                {ticks.map(tick => <g key={tick}>
                    <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} stroke="currentColor"
                        className={tick === 0 ? 'text-muted' : 'text-body-bg-dark'} />
                    <text x={left - 8} y={y(tick) + 4} textAnchor="end">{tick}</text>
                </g>)}
                {dates.map((day, i) => i % interval === 0 && <g key={day}>
                    <line x1={x(i)} x2={x(i)} y1={bottom} y2={bottom + 4} stroke="currentColor" />
                    <text x={x(i)} y={bottom + 19} textAnchor="middle">{day}</text>
                </g>)}
                {visible.map(({ type, color, values }) => {
                    const points: [number, number][] = []
                    dates.forEach((day, i) => {
                        const value = values.get(day)
                        if (value !== undefined) points.push([x(i), y(value)])
                    })
                    return <g key={type} className={color} fill="white" stroke="currentColor" strokeWidth="2">
                        <path d={smooth(points)} fill="none" />
                        {points.map(([cx, cy]) => <circle key={cx} cx={cx} cy={cy} r="2" />)}
                    </g>
                })}
                {index !== null && <line x1={x(index)} x2={x(index)} y1={36} y2={bottom} stroke="currentColor" strokeDasharray="4" />}
            </svg>
            {date && index !== null && <div role="status" className="dashboard-hint bg-white shadow-sm p-2"
                style={x(index) > width / 2 ? { left: 8 } : { right: 8 }}>
                <bdi dir="ltr">{date}</bdi>
                {visible.map(({ type, values, color }) => {
                    const value = values.get(date)
                    const money = type === '收款金额' || type === '佣金金额(已发放)'
                    return <div key={type}><span className={color}>●</span> {t(type)}{' '}
                        <bdi dir="ltr">{money && value != null ? value.toFixed(2) + (currency ? ' ' + currency : '') : value ?? '—'}</bdi>
                    </div>
                })}
            </div>}
        </div>
    </>
}

type RankData = Awaited<ReturnType<typeof rankings[number]['load']>>

export function RankChart({ rows, label }: { rows: RankData, label: string }) {
    const { ref, width, height, index, clamp, events } = usePlot(rows.length)
    if (!rows.length) return <Empty />
    const { ticks, limit } = scale(Math.max(...rows.map(row => row.total)))
    const left = Math.min(width * .46, Math.max(...rows.map(row => row.name.length * 8 + 16)))
    const length = width - left - 24
    const bottom = height - 32
    const step = Math.max(0, bottom - 4) / rows.length
    const active = index === null ? null : rows[index]
    return <div className="dashboard-plot" ref={ref} {...events} aria-label={label} role="group"
        onPointerMove={event => clamp(Math.floor((event.clientY - event.currentTarget.getBoundingClientRect().top - 4) / step))}>
        <svg width="100%" height="100%" aria-hidden="true">
            {ticks.map((tick, i) => <g key={tick} transform={`translate(${left + length * tick / limit} 0)`}>
                <line y1="4" y2={bottom} stroke="currentColor" className={tick ? 'text-body-bg-dark' : 'text-muted'} />
                {i % Math.max(1, Math.ceil(40 * ticks.length / Math.max(1, length))) === 0 &&
                    <text textAnchor="middle" y={bottom + 18}>{tick}</text>}
            </g>)}
            {rows.map(({ name, total }, i) => {
                const chars = Math.max(3, Math.floor((left - 8) / 8))
                return <g key={i} transform={`translate(${left} ${4 + (i + .5) * step})`}>
                    <text x="-8" y="4" textAnchor="end">{name.length > chars ? name.slice(0, chars - 1) + '…' : name}</text>
                    <rect y={-step * .34} width={Math.max(0, length * total / limit)} height={step * .68}
                        fill="currentColor" className={index === i ? 'text-primary-light' : 'text-primary'} />
                </g>
            })}
        </svg>
        {active && <div className="dashboard-hint bg-white shadow-sm p-2" role="status">
            <bdi>{active.name}</bdi> <bdi dir="ltr">{active.total} GB</bdi>
        </div>}
    </div>
}
