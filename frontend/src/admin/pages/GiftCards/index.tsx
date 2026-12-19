import { useCurrencySymbol } from '../../useCurrencySymbol'
import { useEffect, useRef, useState } from 'react'
import { HttpError } from '../../../shared/http'
import { adminDownload, adminGet, adminList, adminPost } from '../../api'
import { AdminModal } from '../../components/GroupDialog'
import { EmptyTable, Pager } from '../../components/Records'
import { previewLabels } from '../../locales/preview'
import { browserTimestamp, timestamp } from '../Orders/model'
import { failure, message } from '../Plans/messages'
import type { Option } from '../Users/accounts'
import { GiftCardEditor } from './GiftCardEditor'
import { cardTypes, displayValue, readCard, type GiftCard, type GiftCardFields } from './model'
import './giftcards.css'

type Panel = { action: 'edit', row?: GiftCard } | { action: 'drop', row: GiftCard }
type Change = { action: 'generate', body: GiftCardFields } | { action: 'drop', body: { id: number } }
const knownErrors = new Set(['礼品卡创建失败', '礼品卡不存在', '礼品卡保存失败', '礼品卡批量生成失败', '未找到礼品卡', '删除失败'])

export function GiftCards() {
    const currency = useCurrencySymbol()
    const { t, rtl } = window.adminI18n
    const fixed = rtl ? 'ant-table-fixed-columns-in-body' : 'plan-fixed-right'
    const [page, setPage] = useState({ current: 1, pageSize: 10, saved: false })
    const [list, setList] = useState<{ rows: GiftCard[], total: number }>()
    const [plans, setPlans] = useState<Map<number, string>>()
    const [failed, setFailed] = useState(false)
    const [panel, setPanel] = useState<Panel>()
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<{ text: string, uncertain?: boolean }>()
    const [copyStatus, setCopyStatus] = useState('')
    const writing = useRef<AbortController | null>(null)

    useEffect(() => () => writing.current?.abort(), [])
    useEffect(() => {
        if (!copyStatus) return
        const timer = window.setTimeout(() => setCopyStatus(''), 2500)
        return () => window.clearTimeout(timer)
    }, [copyStatus])
    useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        Promise.all([
            adminList<GiftCard>('giftcard/fetch', { current: page.current, pageSize: page.pageSize }, signal),
            plans ?? adminGet<Option[]>('plan/fetch', {}, signal).then(options => new Map(options.map(option => {
                if (!Number.isSafeInteger(Number(option.id)) || typeof option.name !== 'string') throw new TypeError()
                return [Number(option.id), option.name]
            }))),
        ]).then(([{ data, total }, names]) => {
            if (signal.aborted) return
            const rows = data.map(readCard)
            if (!rows.length && page.current > 1) {
                setPage({ ...page, current: Math.max(1, Math.min(page.current - 1, Math.ceil(total / page.pageSize))) })
            } else setList({ rows, total })
            setPlans(names)
        }).catch(() => { if (!signal.aborted) setFailed(true) })
        return () => controller.abort()
    }, [page])

    function reload(current = page.current, pageSize = page.pageSize, saved = false) {
        setFailed(false)
        setList(undefined)
        setPage({ current, pageSize, saved })
    }

    async function copy(code: string) {
        try {
            await navigator.clipboard.writeText(code)
            setCopyStatus(t('复制成功'))
        } catch { setCopyStatus(t('复制失败')) }
    }

    function close() {
        setPanel(undefined)
        if (error?.uncertain) reload()
        setError(undefined)
    }

    async function change({ action, body }: Change) {
        if (writing.current || error?.uncertain) return
        const controller = new AbortController()
        writing.current = controller
        setBusy(true)
        setError(undefined)
        try {
            if (action === 'generate' && body.generate_count) {
                const date = browserTimestamp(Date.now() / 1000).replaceAll(':', '-')
                await adminDownload('giftcard/generate', body, 'GIFTCARD ' + date + '.csv', controller.signal)
            } else if (await adminPost('giftcard/' + action, body, controller.signal) !== true) throw new Error()
            if (controller.signal.aborted) return
            setPanel(undefined)
            reload(body.id ? page.current : 1, page.pageSize, true)
        } catch (reason) {
            if (controller.signal.aborted) return
            if (reason instanceof HttpError && knownErrors.has(reason.serverMessage)) {
                setError({ text: t(reason.serverMessage) })
            } else if (reason instanceof HttpError && reason.status < 500) {
                setError({ text: failure(reason.status, reason.serverMessage) })
            } else {
                // A lost response can follow a committed batch. Read back before another attempt.
                setError({ text: message('unknown'), uncertain: true })
            }
        } finally {
            writing.current = null
            if (!controller.signal.aborted) setBusy(false)
        }
    }

    const dialog = {
        busy, disabled: busy || !!error?.uncertain, onClose: close,
        feedback: error && <div role="alert" className="ant-alert ant-alert-error">{error.text}</div>,
    }
    return <div className="admin-plans giftcards block border-bottom" aria-busy={busy || (!list && !failed)}>
        <div className="bg-white">
            <div className="plan-toolbar d-flex align-items-center">
                <button className="ant-btn" type="button" disabled={!list || busy} data-testid="giftcard-add"
                    onClick={() => setPanel({ action: 'edit' })}>
                    <i className="anticon" aria-hidden="true"><i className="si si-plus" /></i>
                    <span>{t('添加礼品卡')}</span>
                </button>
            </div>
            {copyStatus && <div className="ant-message" role="status">
                <div className="ant-message-notice"><span className="ant-message-notice-content">{copyStatus}</span></div>
            </div>}
            {failed ? <div role="alert" className="text-center p-4">
                <p>{page.saved ? message('reload') : t('请求失败')}</p>
                <button type="button" className="ant-btn" onClick={() => reload()}>{previewLabels().retry}</button>
            </div> : !list ? <div role="status" className="text-center p-4">
                <div className="spinner-grow text-primary" aria-hidden="true" />
                <span className="sr-only">{t('正在加载')}</span>
            </div> : <>
                <div className="ant-table">
                    <div className="ant-table-scroll">
                        <div className="ant-table-body overflow-auto" role="region" aria-labelledby="plan-title" tabIndex={0}>
                            <table aria-labelledby="plan-title">
                                <thead className="ant-table-thead"><tr>
                                    <th scope="col">#</th>
                                    {['名称', '类型', '数值', '套餐', '卡密', '剩余次数', '有效期'].map(label =>
                                        <th key={label} scope="col">{t(label)}</th>)}
                                    <th scope="col" className={list.rows.length ? fixed : 'text-right'}>{t('操作')}</th>
                                </tr></thead>
                                <tbody className="ant-table-tbody">
                                    {list.rows.map(row => <tr key={row.id} data-row-key={row.id} className="bg-white">
                                        <td>{row.id}</td>
                                        <td><bdi>{row.name}</bdi></td>
                                        <td>{t(cardTypes[row.type].name)}</td>
                                        <td className="text-nowrap"><bdi>{displayValue(row, currency)}</bdi></td>
                                        <td><bdi>{row.plan_id ? plans?.get(row.plan_id) ?? '-' : '-'}</bdi></td>
                                        <td><button className="ant-tag" type="button" data-testid="giftcard-copy"
                                            aria-label={t('复制') + ' · ' + row.code} onClick={() => copy(row.code)}>
                                            <bdi dir="ltr">{row.code}</bdi>
                                        </button></td>
                                        <td><span className="ant-tag">{row.limit_use ?? t('无限')}</span></td>
                                        <td className="text-nowrap"><bdi dir="ltr">{timestamp(row.started_at)} ~ {timestamp(row.ended_at)}</bdi></td>
                                        <td className={fixed + ' text-nowrap'}>
                                            <button className="plan-link ant-btn-link" type="button" data-testid="giftcard-edit"
                                                onClick={() => setPanel({ action: 'edit', row })}>{t('编辑')}</button>
                                            <span className="ant-divider ant-divider-vertical" aria-hidden="true" />
                                            <button className="plan-link ant-btn-link" type="button" data-testid="giftcard-delete"
                                                onClick={() => setPanel({ action: 'drop', row })}>{t('删除')}</button>
                                        </td>
                                    </tr>)}
                                </tbody>
                            </table>
                        </div>
                    </div>
                    {!list.rows.length && <EmptyTable />}
                </div>
                {!!list.total && <Pager compact {...page} total={list.total} pageSizes={[10, 50, 100, 150]} onChange={reload} />}
            </>}
        </div>
        {panel?.action === 'edit' && plans && <GiftCardEditor currency={currency} {...dialog} row={panel.row} plans={plans}
            save={body => change({ action: 'generate', body })} />}
        {panel?.action === 'drop' && <AdminModal {...dialog} kind="confirm" title={t('警告')} danger
            submit={t('确定')} onSubmit={() => change({ action: 'drop', body: { id: panel.row.id } })}>
            <p>{t('确定要删除该条项目吗？')}</p>
            <strong><bdi>{panel.row.name}</bdi></strong> · #{panel.row.id}
        </AdminModal>}
    </div>
}
