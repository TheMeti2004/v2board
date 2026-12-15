import { useEffect, useRef, useState, type ReactNode } from 'react'
import { HttpError } from '../../../shared/http'
import { adminGet, adminPost, tr } from '../../api'
import { AdminModal } from '../../components/GroupDialog'
import { EmptyTable } from '../../components/Records'
import { previewLabels } from '../../locales/preview'
import { failure, message } from '../Plans/messages'
import { useUnsavedChanges } from '../Plans/usePlanActions'
import { actions, draftFor, isOutbound, matchHint, readRoutes, routeFields, validate, type Route } from './model'
import './routes.css'

type Panel = { kind: 'edit', row?: Route } | { kind: 'drop', row: Route }
type Field = 'remarks' | 'match' | 'action' | 'action_value'
const errors = new Set(['备注不能为空', '匹配值不能为空', '动作类型不能为空', '动作类型参数有误',
    '保存失败', '创建失败', '路由不存在', '删除失败'])

export function ServerRoutes() {
    const { t, rtl } = window.adminI18n
    const actionLabel = rtl ? 'نوع اقدام' : t('动作')
    const [rows, setRows] = useState<Route[]>()
    const [refresh, setRefresh] = useState({ saved: false })
    const [failed, setFailed] = useState(false)
    const [panel, setPanel] = useState<Panel>()
    const [draft, setDraft] = useState(() => draftFor())
    const [submitted, setSubmitted] = useState(false)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<{ text: string, uncertain?: boolean }>()
    const writing = useRef<AbortController | null>(null)
    const form = useRef<HTMLFormElement>(null)
    const disabled = busy || !!error?.uncertain
    const dirty = panel?.kind === 'edit' && JSON.stringify(draft) !== JSON.stringify(draftFor(panel.row))
    useUnsavedChanges(dirty || busy)

    useEffect(() => () => writing.current?.abort(), [])
    useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        adminGet<unknown>('server/route/fetch', {}, signal).then(data => {
            if (!signal.aborted) setRows(readRoutes(data))
        }).catch(() => { if (!signal.aborted) setFailed(true) })
        return () => controller.abort()
    }, [refresh])

    function reload(saved = false) {
        setFailed(false)
        setRows(undefined)
        setRefresh({ saved })
    }

    function open(next?: Panel) {
        if (error?.uncertain) reload()
        setError(undefined)
        setSubmitted(false)
        setDraft(draftFor(next?.row))
        setPanel(next)
    }

    const fields = routeFields(draft)
    const invalid = submitted ? validate(fields) : {}
    async function submit() {
        if (!panel || writing.current || disabled) return
        if (panel.kind === 'edit') {
            setSubmitted(true)
            const [key] = Object.keys(validate(fields))
            if (key) {
                form.current?.querySelector<HTMLElement>('[name="' + key + '"]')?.focus()
                return
            }
        }
        const controller = new AbortController()
        writing.current = controller
        setError(undefined)
        setBusy(true)
        try {
            const id = panel.row?.id
            const result = panel.kind === 'edit'
                ? await adminPost('server/route/save', { id, ...fields }, controller.signal)
                : await adminPost('server/route/drop', { id }, controller.signal)
            if (controller.signal.aborted) return
            if (result !== true) throw new HttpError(502)
            open()
            reload(true)
        } catch (reason) {
            if (controller.signal.aborted) return
            if (reason instanceof HttpError && errors.has(reason.serverMessage)) {
                setError({ text: t(reason.serverMessage) })
            } else if (reason instanceof HttpError && reason.status < 500) {
                setError({ text: failure(reason.status, reason.serverMessage) })
            } else {
                // A lost response can follow a committed create. Re-read before another write.
                setError({ text: message('unknown'), uncertain: true })
            }
        } finally {
            writing.current = null
            if (!controller.signal.aborted) setBusy(false)
        }
    }

    function control(key: Field) {
        const id = 'route-' + key.replace('_', '-')
        return {
            id, name: key, 'data-testid': id, className: 'ant-input', required: true, disabled,
            'aria-invalid': !!invalid[key], 'aria-describedby': invalid[key] ? id + '-error' : undefined,
        }
    }

    function field(key: Field, label: string, input: ReactNode, reference?: string) {
        const { id } = control(key)
        return <div className="form-group">
            <label htmlFor={id}>{label === '动作' ? actionLabel : t(label)}</label>
            {reference && <a className="ant-btn ant-btn-link" href={reference} target="_blank" rel="noreferrer">
                <i className="si si-link" aria-hidden="true" /> {t('填写参考')}
            </a>}
            {input}
            {invalid[key] && <div role="alert" className="text-danger" id={id + '-error'}>{invalid[key]}</div>}
        </div>
    }

    const modal = {
        busy, disabled, onClose: () => open(), onSubmit: submit,
        feedback: error && <div role="alert" className="ant-alert ant-alert-error">{error.text}</div>,
    }
    return <div className="admin-plans server-routes block block-rounded" aria-busy={busy || (!rows && !failed)}>
        <div className="bg-white">
            <div className="plan-toolbar d-flex justify-content-between align-items-center">
                <button className="ant-btn" type="button" disabled={!rows || busy} data-testid="route-add"
                    onClick={() => open({ kind: 'edit' })}>
                    <i className="anticon" aria-hidden="true"><i className="si si-plus" /></i>
                    <span>{t(' 添加路由')}</span>
                </button>
            </div>
            {failed ? <div role="alert" className="text-center p-4">
                <p>{refresh.saved ? message('reload') : t('请求失败')}</p>
                <button className="ant-btn" type="button" data-testid="route-refresh"
                    onClick={() => reload()}>{previewLabels().retry}</button>
            </div> : !rows ? <div role="status" className="text-center p-4">{t('正在加载')}</div> :
                <div className="ant-table">
                    <div className="ant-table-scroll">
                        <div className="ant-table-body overflow-auto" role="region" aria-labelledby="plan-title" tabIndex={0}>
                            <table aria-labelledby="plan-title">
                                <thead className="ant-table-thead"><tr>
                                    <th scope="col">ID</th>
                                    <th scope="col">{t('备注')}</th>
                                    <th scope="col">{t('匹配数量')}</th>
                                    <th scope="col">{actionLabel}</th>
                                    <th scope="col" className="text-right">{t('操作')}</th>
                                </tr></thead>
                                <tbody className="ant-table-tbody">
                                    {rows.map(row => <tr key={row.id} data-row-key={row.id} className="bg-white">
                                        <td>{row.id}</td>
                                        <td><bdi>{row.remarks}</bdi></td>
                                        <td className="text-nowrap">{row.match.length
                                            ? t('匹配 ') + row.match.length + t(' 条规则') : t('无规则时默认')}</td>
                                        <td className="text-nowrap">{t(actions[row.action])}</td>
                                        <td className="text-right text-nowrap">
                                            <button type="button" className="plan-link ant-btn-link" disabled={busy}
                                                data-testid="route-edit" onClick={() => open({ kind: 'edit', row })}>{t('编辑')}</button>
                                            <span className="ant-divider ant-divider-vertical" aria-hidden="true" />
                                            <button type="button" className="plan-link ant-btn-link" disabled={busy}
                                                data-testid="route-delete" onClick={() => open({ kind: 'drop', row })}>{t('删除')}</button>
                                        </td>
                                    </tr>)}
                                </tbody>
                            </table>
                        </div>
                    </div>
                    {!rows.length && <EmptyTable />}
                </div>}
        </div>
        {panel?.kind === 'edit' && <AdminModal {...modal} kind="route"
            title={t(panel.row ? '编辑路由' : '创建路由')} submit={t('提交')}>
            <form ref={form} noValidate onSubmit={event => { event.preventDefault(); void submit() }}>
                {field('remarks', '备注', <input {...control('remarks')} dir="auto" maxLength={255}
                    value={draft.remarks} placeholder={t('请输入备注')}
                    onChange={event => setDraft({ ...draft, remarks: event.target.value })} />)}
                {draft.action !== 'default_out' && field('match', '匹配值',
                    <textarea {...control('match')} dir="ltr" rows={5} spellCheck={false}
                        value={draft.match} placeholder={matchHint(draft.action)}
                        onChange={event => setDraft({ ...draft, match: event.target.value })} />,
                    'https://xtls.github.io/config/routing.html#ruleobject')}
                {field('action', '动作', <select {...control('action')} value={draft.action}
                    onChange={event => setDraft({ ...draft, action: event.target.value })}>
                    <option disabled value="">{t('请选择动作')}</option>
                    {Object.entries(actions).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
                </select>)}
                {draft.action === 'dns' && field('action_value', 'DNS服务器',
                    <input {...control('action_value')} dir="ltr" value={draft.dns}
                        placeholder={t('请输入用于解析的DNS服务器地址')}
                        onChange={event => setDraft({ ...draft, dns: event.target.value })} />)}
                {isOutbound(draft.action) && field('action_value', 'Xray出站配置',
                    <textarea {...control('action_value')} dir="ltr" rows={8} spellCheck={false}
                        placeholder={'{\n    "tag": "…",\n    "protocol": "…",\n    "settings": {}\n}'}
                        value={draft.outbound} onChange={event => setDraft({ ...draft, outbound: event.target.value })} />,
                    'https://xtls.github.io/config/outbound.html')}
            </form>
        </AdminModal>}
        {panel?.kind === 'drop' && <AdminModal {...modal} kind="confirm" danger submit={t('删除')}
            title={tr('Delete route?', 'مسیر حذف شود؟', '删除路由？')}>
            <strong><bdi>{panel.row.remarks}</bdi></strong> · #{panel.row.id}
        </AdminModal>}
    </div>
}
