import { useEffect, useRef, useState } from 'react'
import { HttpError } from '../../../shared/http'
import { adminGet, adminPost } from '../../api'
import { AdminModal } from '../../components/GroupDialog'
import { EmptyTable } from '../../components/Records'
import { previewLabels } from '../../locales/preview'
import { failure, message } from '../Plans/messages'
import { readPayment, type Payment } from './model'
import { PaymentEditor } from './PaymentEditor'
import './payments.css'

type Panel = { action: 'edit', row?: Payment } | { action: 'drop', row: Payment }
const knownErrors = new Set(['支付方式不存在', '请在站点配置中配置站点地址', '显示名称不能为空', '网关参数不能为空',
    '配置参数不能为空', '自定义通知域名格式有误', '固定手续费格式有误', '百分比手续费范围须在0.1-100之间', '保存失败'])

export function Payments() {
    const { t, rtl } = window.adminI18n
    const labels = previewLabels()
    const fixed = rtl ? 'ant-table-fixed-columns-in-body' : 'plan-fixed-right'
    const hint = t('支付网关将会把数据通知到本地址，请通过防火墙放行本地址。')
    const [rows, setRows] = useState<Payment[]>()
    const [refresh, setRefresh] = useState({ saved: false })
    const [failed, setFailed] = useState(false)
    const [panel, setPanel] = useState<Panel>()
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<{ text: string, uncertain?: boolean }>()
    const [copyStatus, setCopyStatus] = useState('')
    const [sortMenu, setSortMenu] = useState<number>()
    const dragging = useRef<number | null>(null)
    const writing = useRef<AbortController | null>(null)

    useEffect(() => () => writing.current?.abort(), [])
    useEffect(() => {
        const controller = new AbortController()
        adminGet<unknown[]>('payment/fetch', {}, controller.signal).then(data => {
            if (!controller.signal.aborted) setRows(data.map(readPayment))
        }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
        return () => controller.abort()
    }, [refresh])
    useEffect(() => {
        if (!copyStatus) return
        const timer = window.setTimeout(() => setCopyStatus(''), 2500)
        return () => window.clearTimeout(timer)
    }, [copyStatus])

    function reload(saved = false) {
        setFailed(false)
        setRows(undefined)
        setRefresh({ saved })
    }

    function open(next?: Panel) {
        if (error?.uncertain && panel) reload()
        setError(undefined)
        setSortMenu(undefined)
        setPanel(next)
    }

    async function change(action: 'save' | 'drop' | 'show' | 'sort', body: object) {
        if (writing.current || !rows || (panel && error?.uncertain)) return
        const controller = new AbortController()
        writing.current = controller
        setBusy(true)
        setError(undefined)
        try {
            if (await adminPost('payment/' + action, body, controller.signal) !== true) throw new Error()
            if (controller.signal.aborted) return
            open()
            reload(true)
        } catch (reason) {
            if (controller.signal.aborted) return
            if (reason instanceof HttpError && knownErrors.has(reason.serverMessage)) {
                setError({ text: t(reason.serverMessage) })
            } else if (reason instanceof HttpError && reason.status < 500) {
                setError({ text: failure(reason.status, reason.serverMessage) })
            } else {
                // A lost response can follow a committed create or toggle. Read back before another attempt.
                setError({ text: message('unknown'), uncertain: true })
            }
            if (!panel) reload()
        } finally {
            writing.current = null
            if (!controller.signal.aborted) setBusy(false)
        }
    }

    function move(from: number, to: number) {
        setSortMenu(undefined)
        if (!rows || from === to || !rows[from] || !rows[to]) return
        const ids = rows.map(row => row.id)
        ids.splice(to, 0, ...ids.splice(from, 1))
        void change('sort', { ids })
    }

    async function copy(url: string) {
        try {
            await navigator.clipboard.writeText(url)
            setCopyStatus(t('复制成功'))
        } catch { setCopyStatus(t('复制失败')) }
    }

    const dialog = {
        busy, disabled: busy || !!error?.uncertain, onClose: () => open(),
        feedback: error && <div role="alert" className="ant-alert ant-alert-error">{error.text}</div>,
    }
    return <div className="admin-plans payments block block-rounded" aria-busy={busy || (!rows && !failed)}>
        <div className="bg-white">
            <div className="plan-toolbar">
                <button className="ant-btn" type="button" disabled={!rows || busy} data-testid="payment-add"
                    onClick={() => open({ action: 'edit' })}>
                    <i className="anticon" aria-hidden="true"><i className="si si-plus" /></i>
                    <span>{t('添加支付方式')}</span>
                </button>
            </div>
            {copyStatus && <div className="ant-message" role="status">
                <div className="ant-message-notice"><span className="ant-message-notice-content">{copyStatus}</span></div>
            </div>}
            {!panel && dialog.feedback}
            {failed ? <div role="alert" className="text-center p-4">
                <p>{refresh.saved ? message('reload') : t('请求失败')}</p>
                <button type="button" className="ant-btn" onClick={() => reload()}>{labels.retry}</button>
            </div> : !rows ? <div role="status" className="text-center p-4">
                <div className="spinner-grow text-primary" aria-hidden="true" />
                <span className="sr-only">{t('正在加载')}</span>
            </div> : <div className="ant-table">
                <div className="ant-table-scroll">
                    <div className="ant-table-body overflow-auto" role="region" aria-labelledby="plan-title" tabIndex={0}>
                        <table aria-labelledby="plan-title">
                            <thead className="ant-table-thead"><tr>
                                <th scope="col">ID</th>
                                {['启用', '显示名称', '支付接口'].map(label => <th key={label} scope="col">{t(label)}</th>)}
                                <th scope="col">{t('通知地址 ')}
                                    <i className="si si-question" tabIndex={0} role="img" aria-label={hint} title={hint} />
                                </th>
                                <th scope="col" className={fixed + ' text-nowrap'}>{t('操作')}</th>
                            </tr></thead>
                            <tbody className="ant-table-tbody">
                                {rows.map((row, index) => <tr key={row.id} data-row-key={row.id} className="bg-white"
                                    onDragOver={event => { if (dragging.current !== null) event.preventDefault() }}
                                    onDrop={event => {
                                        if (dragging.current === null) return
                                        event.preventDefault()
                                        move(dragging.current, index)
                                        dragging.current = null
                                    }}>
                                    <td>
                                        <div className="d-flex align-items-center" onBlur={event => {
                                            if (!event.currentTarget.contains(event.relatedTarget)) setSortMenu(undefined)
                                        }} onKeyDown={event => {
                                            if (event.key === 'Escape') {
                                                event.currentTarget.querySelector('button')?.focus()
                                                setSortMenu(undefined)
                                            }
                                        }}>
                                            <button type="button" className="plan-sort" data-testid="payment-sort"
                                                aria-expanded={sortMenu === row.id} title={t('拖动排序')}
                                                aria-label={t('排序') + ' · ' + row.name} disabled={busy || rows.length < 2}
                                                draggable={!busy && rows.length > 1}
                                                onDragStart={event => {
                                                    dragging.current = index
                                                    event.dataTransfer.effectAllowed = 'move'
                                                    event.dataTransfer.setData('text/plain', String(row.id))
                                                }}
                                                onDragEnd={() => { dragging.current = null }}
                                                onClick={() => setSortMenu(sortMenu === row.id ? undefined : row.id)}>
                                                <i className="si si-menu" aria-hidden="true" />
                                            </button>
                                            {sortMenu === row.id && <>
                                                <button className="ant-btn px-2" type="button" data-testid="payment-up"
                                                    disabled={busy || !index} aria-label={labels.moveUp}
                                                    onClick={() => move(index, index - 1)}>↑</button>
                                                <button className="ant-btn px-2" type="button" data-testid="payment-down"
                                                    disabled={busy || index === rows.length - 1} aria-label={labels.moveDown}
                                                    onClick={() => move(index, index + 1)}>↓</button>
                                            </>}
                                            <span className="mx-1">{row.id}</span>
                                        </div>
                                    </td>
                                    <td><button type="button" role="switch" aria-checked={row.enable} disabled={busy}
                                        aria-label={t('启用') + ' · ' + row.name} data-testid="payment-show"
                                        className={'ant-switch ant-switch-small' + (row.enable ? ' ant-switch-checked' : '')}
                                        onClick={() => change('show', { id: row.id })} /></td>
                                    <td><bdi>{row.name}</bdi></td>
                                    <td><bdi>{row.payment}</bdi></td>
                                    <td><button className="plan-link" type="button" data-testid="payment-copy"
                                        title={t('复制')} aria-label={t('复制') + ' · ' + t('通知地址 ') + row.name}
                                        onClick={() => copy(row.notify_url)}><bdi dir="ltr">{row.notify_url}</bdi></button></td>
                                    <td className={fixed + ' text-nowrap'}>
                                        <button className="plan-link ant-btn-link" type="button" data-testid="payment-edit"
                                            disabled={busy} onClick={() => open({ action: 'edit', row })}>{t('编辑')}</button>
                                        <span className="ant-divider ant-divider-vertical" aria-hidden="true" />
                                        <button className="plan-link ant-btn-link" type="button" data-testid="payment-delete"
                                            disabled={busy} onClick={() => open({ action: 'drop', row })}>{t('删除')}</button>
                                    </td>
                                </tr>)}
                            </tbody>
                        </table>
                    </div>
                </div>
                {!rows.length && <EmptyTable />}
            </div>}
        </div>
        {panel?.action === 'edit' && <PaymentEditor {...dialog} row={panel.row} save={body => change('save', body)} />}
        {panel?.action === 'drop' && <AdminModal {...dialog} kind="confirm" title={t('警告')} danger
            submit={t('确定')} onSubmit={() => change('drop', { id: panel.row.id })}>
            <p>{t('确定要删除该条项目吗？')}</p>
            <strong><bdi>{panel.row.name}</bdi></strong> · #{panel.row.id}
        </AdminModal>}
    </div>
}
