import { useEffect, useRef, useState } from 'react'
import { HttpError } from '../../../shared/http'
import { adminDownload, adminGet, adminList, adminPost } from '../../api'
import { AdminModal } from '../../components/GroupDialog'
import { EmptyTable, Pager } from '../../components/Records'
import { previewLabels } from '../../locales/preview'
import { browserTimestamp, timestamp } from '../Orders/model'
import { failure, message } from '../Plans/messages'
import type { Option } from '../Users/accounts'
import { CouponEditor } from './CouponEditor'
import { readCoupon, type Coupon, type Payload } from './model'
import './coupons.css'

type Panel = { action: 'edit', row?: Coupon } | { action: 'drop', row: Coupon }
type Change = { action: 'generate', body: Payload } | { action: 'show' | 'drop', body: { id: number } }
const initialPage = { current: 1, pageSize: 10 }
const knownErrors = new Set(['优惠券不存在', '生成失败', '删除失败', '创建失败', '保存失败'])

async function write(change: Change, signal: AbortSignal) {
    if (change.action === 'generate' && change.body.generate_count) {
        const date = browserTimestamp(Date.now() / 1000).replaceAll(':', '-')
        await adminDownload('coupon/generate', change.body, 'COUPON ' + date + '.csv', signal)
    } else if (await adminPost('coupon/' + change.action, change.body, signal) !== true) {
        throw new HttpError(502)
    }
}

export function Coupons() {
    const { t, rtl } = window.adminI18n
    const fixed = rtl ? 'ant-table-fixed-columns-in-body' : 'plan-fixed-right'
    const [page, setPage] = useState(initialPage)
    const [list, setList] = useState<{ rows: Coupon[], total: number, plans: Option[] }>()
    const [panel, setPanel] = useState<Panel>()
    const [busy, setBusy] = useState(true)
    const [failed, setFailed] = useState(false)
    const [error, setError] = useState('')
    const [uncertain, setUncertain] = useState(false)
    const [copied, setCopied] = useState(false)
    const active = useRef<AbortController | null>(null)
    const disabled = busy || failed || uncertain

    useEffect(() => {
        void refresh()
        return () => active.current?.abort()
    }, [])

    useEffect(() => {
        if (!copied) return
        const timer = window.setTimeout(() => setCopied(false), 2000)
        return () => window.clearTimeout(timer)
    }, [copied])

    async function copy(code: string) {
        setError('')
        try {
            await navigator.clipboard.writeText(code)
            setCopied(true)
        } catch { setError(t('复制失败')) }
    }

    function open(next?: Panel) {
        setError('')
        setPanel(next)
        if (uncertain) {
            setUncertain(false)
            void refresh()
        }
    }

    async function refresh(next = page, change?: Change) {
        if (active.current && !active.current.signal.aborted) return
        const controller = new AbortController()
        active.current = controller
        const { signal } = controller
        setBusy(true)
        setFailed(false)
        setError('')
        let accepted = false
        try {
            if (change) {
                try {
                    await write(change, signal)
                    if (signal.aborted) return
                    accepted = true
                    open()
                } catch (reason) {
                    if (signal.aborted) return
                    if (reason instanceof HttpError && (reason.status < 500 || knownErrors.has(reason.serverMessage))) {
                        setError(knownErrors.has(reason.serverMessage) ? t(reason.serverMessage)
                            : failure(reason.status, reason.serverMessage))
                        return
                    }
                    // A lost response can follow a committed batch or toggle. Re-read before any retry.
                    setError(message('unknown'))
                    if (change.action !== 'show') {
                        setUncertain(true)
                        return
                    }
                }
            }
            let [result, plans] = await Promise.all([
                adminList<unknown>('coupon/fetch', next, signal),
                list?.plans ?? adminGet<Option[]>('plan/fetch', {}, signal),
            ])
            if (signal.aborted) return
            if (!Array.isArray(plans) || plans.some(plan => !Number.isSafeInteger(Number(plan.id)) || Number(plan.id) <= 0 ||
                typeof plan.name !== 'string')) throw new TypeError('Invalid plan list')
            const last = Math.max(1, Math.ceil(result.total / next.pageSize))
            if (next.current > last) {
                next = { ...next, current: last }
                result = await adminList<unknown>('coupon/fetch', next, signal)
                if (signal.aborted) return
            }
            setList({ plans, rows: result.data.map(readCoupon), total: result.total })
            setPage(next)
        } catch {
            if (signal.aborted) return
            setFailed(true)
            setError(accepted ? message('reload') : t('请求失败'))
        } finally {
            if (!signal.aborted) {
                active.current = null
                setBusy(false)
            }
        }
    }

    const feedback = error && <div role="alert" className="ant-alert ant-alert-error">
        {error}
        {failed && <button className="ant-btn" type="button" onClick={() => refresh()}>
            {list ? previewLabels().refresh : previewLabels().retry}
        </button>}
    </div>

    return <div className="admin-plans coupons block border-bottom" aria-busy={busy}>
        <div className="bg-white">
            <div className="plan-toolbar d-flex align-items-center">
                <button className="ant-btn" type="button" data-testid="coupon-add" disabled={disabled}
                    onClick={() => open({ action: 'edit' })}>
                    <i className="anticon" aria-hidden="true"><i className="si si-plus" /></i>
                    <span>{t(' 添加优惠券')}</span>
                </button>
            </div>
            {!panel && feedback}
            {copied && <div className="ant-message" role="status">
                <div className="ant-message-notice"><span className="ant-message-notice-content">{t('复制成功')}</span></div>
            </div>}
            {busy && !panel && <div className="text-center p-4" role="status">{t('正在加载')}</div>}
            {list && <div className="ant-table">
                <div className="ant-table-scroll">
                    <div className="ant-table-body overflow-auto" role="region" aria-labelledby="plan-title" tabIndex={0}>
                        <table aria-labelledby="plan-title">
                            <thead className="ant-table-thead"><tr>
                                <th scope="col">#</th>
                                <th scope="col">{t('启用')}</th>
                                <th scope="col">{t('券名称')}</th>
                                <th scope="col">{t('类型')}</th>
                                <th scope="col">{t('券码')}</th>
                                <th scope="col">{t('剩余次数')}</th>
                                <th scope="col">{t('有效期')}</th>
                                <th scope="col" className={list.rows.length ? fixed : 'text-right'}>{t('操作')}</th>
                            </tr></thead>
                            <tbody className="ant-table-tbody">
                                {list.rows.map(row => <tr key={row.id} data-row-key={row.id} className="bg-white">
                                    <td>{row.id}</td>
                                    <td><button type="button" role="switch" aria-checked={row.show}
                                        aria-label={t('启用') + ' · ' + row.name} data-testid="coupon-show" disabled={disabled}
                                        className={'ant-switch ant-switch-small' + (row.show ? ' ant-switch-checked' : '')}
                                        onClick={() => refresh(page, { action: 'show', body: { id: row.id } })} /></td>
                                    <td><bdi>{row.name}</bdi></td>
                                    <td>{t(row.type === 1 ? '金额' : '比例')}</td>
                                    <td><button className="ant-tag" type="button" data-testid="coupon-copy" disabled={disabled}
                                        aria-label={t('复制') + ' · ' + row.code} onClick={() => copy(row.code)}>
                                        <bdi>{row.code}</bdi>
                                    </button></td>
                                    <td><span className="ant-tag">{row.limit_use ?? t('无限')}</span></td>
                                    <td className="text-nowrap"><bdi dir="ltr">
                                        {timestamp(row.started_at)} ~ {timestamp(row.ended_at)}
                                    </bdi></td>
                                    <td className={fixed + ' text-nowrap'}>
                                        <button className="plan-link ant-btn-link" type="button" disabled={disabled}
                                            data-testid="coupon-edit" onClick={() => open({ action: 'edit', row })}>{t('编辑')}</button>
                                        <span className="ant-divider ant-divider-vertical" aria-hidden="true" />
                                        <button className="plan-link ant-btn-link" type="button" disabled={disabled}
                                            data-testid="coupon-delete" onClick={() => open({ action: 'drop', row })}>{t('删除')}</button>
                                    </td>
                                </tr>)}
                            </tbody>
                        </table>
                    </div>
                </div>
                {!busy && !failed && !list.rows.length && <EmptyTable />}
            </div>}
            {!!list?.total && <Pager compact {...page} total={list.total} pageSizes={[10, 50, 100, 150]}
                onChange={(current, pageSize) => refresh({ current, pageSize })} />}
        </div>
        {panel?.action === 'edit' && list && <CouponEditor original={panel.row} plans={list.plans} busy={busy} disabled={disabled}
            feedback={feedback} close={() => open()} save={body => refresh(page, { action: 'generate', body })} />}
        {panel?.action === 'drop' && <AdminModal kind="confirm" title={t('警告')} busy={busy} disabled={disabled}
            danger feedback={feedback} submit={t('确定')} onClose={() => open()}
            onSubmit={() => refresh(page, { action: 'drop', body: { id: panel.row.id } })}>
            <p>{t('确定要删除该条项目吗？')}</p>
            <strong><bdi>{panel.row.name}</bdi></strong> · #{panel.row.id}
        </AdminModal>}
    </div>
}
