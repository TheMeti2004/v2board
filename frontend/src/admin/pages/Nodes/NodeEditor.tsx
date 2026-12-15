import { useEffect, useRef, useState, type ReactNode } from 'react'
import { HttpError } from '../../../shared/http'
import { adminPost, tr } from '../../api'
import { GroupDialog } from '../../components/GroupDialog'
import { Drawer } from '../../components/Records'
import { failure, message } from '../Plans/messages'
import { useUnsavedChanges } from '../Plans/usePlanActions'
import { initialValues, loadGroups, payload, types, type Choices, type NodeData, type NodeRow, type NodeType, type Values } from './model'
import { Settings, type Section } from './Settings'

interface Props {
    type: NodeType
    data: NodeData
    row?: NodeRow
    busy: boolean
    locked: boolean
    feedback: ReactNode
    onSave: (values: Values) => void
    onGroups: (groups: Choices) => void
    onClose: () => void
}

const ciphers = ['aes-128-gcm', 'aes-192-gcm', 'aes-256-gcm', 'chacha20-ietf-poly1305',
    '2022-blake3-aes-128-gcm', '2022-blake3-aes-256-gcm']
const networks = { tcp: 'TCP', ws: 'WebSocket', grpc: 'gRPC', kcp: 'mKCP', httpupgrade: 'HTTPUpgrade', xhttp: 'XHTTP' }
const protocols = { anytls: types.anytls, hysteria2: 'Hysteria2', shadowsocks: types.shadowsocks,
    trojan: types.trojan, tuic: types.tuic, vless: types.vless, vmess: types.vmess }
const requiredMessages: Record<string, string> = {
    name: '节点名称不能为空', host: '节点地址不能为空', group_id: '权限组不能为空',
    port: '连接端口不能为空', server_port: '后端服务端口不能为空', rate: '倍率不能为空',
    network: '传输协议不能为空', cipher: '加密方式不能为空',
}
const optionalDefaults: Record<string, string> = { udp_relay_mode: 'native', congestion_control: 'cubic' }
type Options = Record<string, string> | string[]

function strings(input: unknown) {
    return Array.isArray(input) ? input.map(String) : []
}

function Tags({ name, label, value, onChange }: { name: string, label: string, value: string[], onChange: (items: string[]) => void }) {
    const { t } = window.adminI18n
    const [input, setInput] = useState('')
    function add() {
        const tag = input.trim()
        if (tag && !value.includes(tag)) onChange([...value, tag])
        setInput('')
    }
    return <div className="form-group">
        <label htmlFor={'node-' + name}>{label}</label>
        <div>{value.map(item => <span className="ant-tag" key={item}><bdi>{item}</bdi>
            <button type="button" className="node-tag-remove" aria-label={t(' 删除') + ' · ' + item}
                onClick={() => onChange(value.filter(entry => entry !== item))}>×</button>
        </span>)}</div>
        <input className="ant-input" name={name} id={'node-' + name} value={input} onBlur={add}
            placeholder={t(name === 'tags' ? '输入后回车添加标签' : '常见头部:X-Forwarded-For CF-Connecting-IP X-Real-IP')}
            onChange={event => setInput(event.currentTarget.value)}
            onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); add() } }} />
    </div>
}

export function NodeEditor({ type, row, data, busy, locked, feedback, onSave, onGroups, onClose }: Props) {
    const { t } = window.adminI18n
    const [initial] = useState(() => initialValues(type, row))
    const [draft, setDraft] = useState(initial)
    const [error, setError] = useState<{ name: string, text: string }>()
    const [section, setSection] = useState<Section>()
    const [addGroup, setAddGroup] = useState(false)
    const [commandVisible, setCommandVisible] = useState(false)
    const form = useRef<HTMLFormElement>(null)
    const dirty = JSON.stringify(draft) !== JSON.stringify(initial)
    useUnsavedChanges(dirty || busy)
    const v2 = type === 'v2node'
    const protocol = v2 ? String(draft.protocol ?? '') : type
    const vmess = type === 'vmess'
    const secured = ['trojan', 'hysteria', 'anytls', 'tuic'].includes(type)
    const hasTls = type === 'vless' || vmess
    const none = t('无')
    const flags = { 0: t('否'), 1: t('是') }
    const parentNames = Object.fromEntries(data.rows.filter(item => item.type === type && item.id !== row?.id)
        .map(item => [item.id, item.name]))
    const value = (name: string) => String(draft[name] ?? '')
    function change(name: string, next: unknown) {
        setError(undefined)
        setDraft(current => {
            const updated = { ...current, [name]: next }
            if (name === 'protocol') {
                const proto = String(next)
                if (['anytls', 'trojan', 'hysteria2', 'tuic'].includes(proto)) updated.tls = 1
                else if (proto === 'shadowsocks' || (proto === 'vmess' && Number(current.tls) === 2)) updated.tls = 0
                if (proto === 'shadowsocks' && !updated.cipher) updated.cipher = ciphers[0]
                if (proto === 'tuic') {
                    updated.congestion_control ??= 'cubic'
                    updated.udp_relay_mode ??= 'native'
                }
                updated.network = 'tcp'
            }
            if (name === 'version') updated.obfs = null
            if (name === 'network' && next !== 'tcp' && type === 'vless') updated.flow = null
            return updated
        })
    }

    function close() {
        if (!dirty || window.confirm(message('unsaved'))) onClose()
    }
    function submit() {
        if (busy || locked) return
        const invalid = form.current?.querySelector<HTMLInputElement | HTMLSelectElement>('input:invalid, select:invalid')
        if (invalid) {
            const text = invalid.validity.badInput ? '数值格式有误' : requiredMessages[invalid.name] ?? '必填'
            setError({ name: invalid.name, text: t(text) })
            invalid.focus()
            return
        }
        onSave(payload(draft))
    }

    function props(name: string) {
        return { id: 'node-' + name, name, className: 'ant-input', 'data-testid': 'node-' + name,
            'aria-invalid': error?.name === name, 'aria-describedby': error?.name === name ? 'node-invalid' : undefined }
    }
    function field(name: string, label: string, control: ReactNode, columns = '', action?: ReactNode) {
        return <div className={'form-group ' + columns}>
            <label htmlFor={'node-' + name}>{label}</label>{action}{control}
            {error?.name === name && <div role="alert" id="node-invalid" className="text-danger">{error.text}</div>}
        </div>
    }
    function input(name: string, label: string, placeholder: string, columns = '') {
        const numeric = ['rate', 'up_mbps', 'down_mbps'].includes(name)
        const required = ['rate', 'name', 'host', 'port', 'server_port'].includes(name)
        const control = <input {...props(name)} value={value(name)} placeholder={t(placeholder)} required={required}
            type={numeric ? 'number' : name === 'obfs_password' ? 'password' : 'text'}
            step={numeric ? 'any' : undefined} pattern={required && !numeric ? '.*\\S.*' : undefined}
            dir={name === 'name' ? 'auto' : 'ltr'} onChange={event => change(name, event.currentTarget.value)} />
        const unit = numeric && (name === 'rate' ? 'x' : 'Mbps')
        return field(name, t(label), unit ? <div className="ant-input-group">{control}
            <span className="ant-input-group-addon">{unit}</span></div> : control, columns)
    }
    function select(name: string, label: string, options: Options, columns = '', link?: Section) {
        const list = Array.isArray(options) ? Object.fromEntries(options.map(item => [item, item])) : options
        const current = value(name) || optionalDefaults[name] || ''
        const required = !Object.hasOwn(list, '')
        const numeric = ['version', 'tls', 'insecure', 'allow_insecure', 'disable_sni', 'zero_rtt_handshake'].includes(name)
        const action = link && <button className="plan-link ant-btn-link" type="button" data-testid={'node-open-' + link}
            onClick={() => setSection(link)}>{t('编辑配置')}</button>
        return field(name, label, <select {...props(name)} required={required} value={current}
            onChange={event => change(name, numeric ? Number(event.currentTarget.value) : event.currentTarget.value || null)}>
            {required && <option value="" disabled>{name === 'network' ? t('选择传输协议') : '—'}</option>}
            {current && !Object.hasOwn(list, current) && <option value={current}>{current}</option>}
            {Object.entries(list).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </select>, columns, action)
    }
    function multiple(name: 'group_id' | 'route_id', options: Choices) {
        const selected = strings(draft[name])
        const group = name === 'group_id'
        const all = new Map(options)
        for (const id of selected) if (!all.has(id)) all.set(id, '#' + id)
        return field(name, t(group ? '权限组 ' : '路由组'),
            <select {...props(name)} multiple required={group} value={selected} size={Math.min(4, Math.max(2, all.size))}
                onChange={event => {
                    // Route priority follows selection order, which can differ from DOM option order.
                    const ids = Array.from(event.currentTarget.selectedOptions, item => item.value)
                    const ordered = [...selected.filter(id => ids.includes(id)), ...ids.filter(id => !selected.includes(id))]
                    change(name, ordered.length ? ordered : null)
                }}>
                {[...all].map(([key, text]) => <option key={key} value={key}>{text}</option>)}
            </select>, '', group && <button type="button" className="plan-link ant-btn-link" data-testid="node-group-add"
                onClick={() => setAddGroup(true)}>{t('添加权限组')}</button>)
    }
    function tags(name: string, label: string) {
        return <Tags name={name} label={t(label)} value={strings(draft[name])}
            onChange={items => change(name, items.length ? items : null)} />
    }

    function security() {
        const options: Record<string, string> = vmess ? { 0: t('不支持'), 1: t('支持') } : { 1: 'TLS' }
        if (['vless', 'vmess'].includes(protocol) && !vmess) options[0] = none
        if (['vless', 'anytls'].includes(protocol)) options[2] = 'Reality'
        return select('tls', vmess ? 'TLS' : t('安全性 '), options, v2 ? 'col-md-6' : 'col-md-4',
            Number(draft.tls) ? (vmess ? 'tlsSettings' : 'tls_settings') : undefined)
    }

    function transport() {
        const options: Record<string, string> = { ...networks }
        if (v2 || protocol === 'trojan') delete options.kcp
        if (protocol === 'trojan') {
            delete options.httpupgrade
            delete options.xhttp
        }
        return select('network', t('传输协议 '), protocol === 'shadowsocks' ? { tcp: 'TCP', http: t('HTTP伪装') } : options,
            '', vmess ? 'networkSettings' : 'network_settings')
    }

    function obfuscation(key: 'path' | 'host', label: string, columns: string) {
        const settings = draft.obfs_settings as Values | null
        const name = 'obfs_settings.' + key
        return field(name, label, <input {...props(name)} dir="ltr" value={String(settings?.[key] ?? '')}
            onChange={event => change('obfs_settings', { ...settings, [key]: event.currentTarget.value })} />, columns)
    }

    const serverName = input('server_name', '服务器名称指示(sni)', '当节点地址与证书不一致时用于证书验证')
    const ports = secured ? 'col-md-4' : 'col-md-6'
    const firstVersion = type === 'hysteria' && Number(draft.version) === 1
    const command = row?.values.install_command
    return <Drawer title={t(row ? '编辑节点' : '新建节点') + ' · ' + types[type]} onClose={close} busy={busy}
        footer={<>
            {feedback}
            <button className="ant-btn" type="button" data-testid={section ? undefined : 'node-cancel'} disabled={busy} onClick={close}>{t('取消')}</button>
            <button className="ant-btn ant-btn-primary" type="submit" form="node-form" data-testid={section ? undefined : 'node-save'} disabled={busy || locked}>
                {t(busy ? '正在加载' : '提交')}
            </button>
        </>}>
        <form ref={form} id="node-form" autoComplete="off" noValidate onSubmit={event => { event.preventDefault(); submit() }}>
            <fieldset disabled={busy || locked}>
                <div className="row">
                    {input('name', '节点名称', '请输入节点名称', 'col-8')}
                    {input('rate', '倍率', '请输入节点倍率', 'col-4')}
                </div>
                {tags('tags', '节点标签')}
                {multiple('group_id', data.groups)}
                {type === 'hysteria' && select('version', t('HYSTERIA版本'), { 1: 'v1', 2: 'v2' })}
                <div className="row">
                    {input('host', v2 ? '连接地址' : '节点地址', hasTls ? '请输入连接地址' : '地址或IP',
                        v2 ? 'col-md-6' : hasTls ? 'col-md-8' : 'col-12')}
                    {hasTls && security()}
                    {v2 && input('listen_ip', '监听地址', '地址或IP默认为0.0.0.0', 'col-md-6')}
                </div>
                <div className="row">
                    {input('port', '连接端口', '用户连接端口', ports)}
                    {input('server_port', '服务端口', hasTls ? '非NAT同连接端口' : '服务端开放端口', ports)}
                    {secured && select(type === 'trojan' ? 'allow_insecure' : 'insecure', t('允许不安全'), flags, 'col-md-4')}
                </div>
                {secured && type !== 'tuic' && serverName}
                {v2 && <div className="row">
                    {select('protocol', t('节点协议'), protocols, 'col-md-6')}
                    {protocol && protocol !== 'shadowsocks' && security()}
                </div>}
                {(hasTls || type === 'trojan' || (v2 && protocol && !['hysteria2', 'tuic'].includes(protocol))) && transport()}
                {v2 && ['xhttp', 'ws', 'grpc'].includes(value('network')) &&
                    tags('trusted_x_forwarded_for', '信任的XFF头部(获取真实IP)')}
                {protocol === 'anytls' && <div className="form-group">
                    <button className="ant-btn" type="button" data-testid="node-open-padding_scheme"
                        onClick={() => setSection('padding_scheme')}>{t('编辑填充方案')}</button>
                </div>}
                {(type === 'hysteria' || protocol === 'hysteria2') && <>
                    <div className="row">
                        {select('obfs', t('混淆方式obfs'), firstVersion ? { '': none, xplus: 'xplus' } :
                            { '': none, salamander: 'salamander' }, 'col-md-6')}
                        {input('obfs_password', firstVersion ? '混淆密码obfsParam' : '混淆密码obfs_password', '留空自动生成', 'col-md-6')}
                    </div>
                    {input('up_mbps', '上行带宽', '服务端发送带宽,留空或填0使用BBR')}
                    {input('down_mbps', '下行带宽', '服务端接收带宽,留空或填0使用BBR')}
                </>}
                {protocol === 'tuic' && <>
                    <div className="row">
                        {select('disable_sni', t('禁用SNI'), flags, 'col-md-6')}
                        {select('udp_relay_mode', t('数据包中继模式'), ['native', 'quic'], 'col-md-6')}
                    </div>
                    {!v2 && serverName}
                    <div className="row">
                        {select('congestion_control', t('拥塞控制算法'), ['cubic', 'new_reno', 'bbr'], 'col-md-6')}
                        {select('zero_rtt_handshake', t('客户端启用 0-RTT'), flags, 'col-md-6')}
                    </div>
                </>}
                {protocol === 'shadowsocks' && select('cipher', t('加密算法'), ciphers)}
                {type === 'shadowsocks' && <>
                    {select('obfs', t('混淆'), { '': none, http: 'HTTP' })}
                    {draft.obfs === 'http' && <div className="row">
                        {obfuscation('path', t('路径'), 'col-4')}
                        {obfuscation('host', 'Host', 'col-8')}
                    </div>}
                </>}
                {protocol === 'vless' && <>
                    {select('encryption', t('加密方式 '), { '': none, mlkem768x25519plus: 'MLKEM768X25519PLUS' }, '',
                        draft.encryption ? 'encryption_settings' : undefined)}
                    {select('flow', t('XTLS流控算法'), v2 || draft.network === 'tcp'
                        ? { '': none, 'xtls-rprx-vision': 'xtls-rprx-vision' } : { '': none })}
                </>}
                {select('parent_id', t('父节点 '), { '': none, ...parentNames })}
                {multiple('route_id', data.routes)}
                {v2 && typeof command === 'string' && command && <div className="form-group">
                    <label htmlFor="node-command">{t('一键安装指令')}</label>
                    <button type="button" className="plan-link ant-btn-link" onClick={() => setCommandVisible(!commandVisible)}>
                        {commandVisible ? tr('Hide', 'پنهان کردن', '隐藏') : t('查看')}
                    </button>
                    <textarea id="node-command" className="ant-input" readOnly rows={4} value={commandVisible ? command : '••••••••'} />
                </div>}
            </fieldset>
        </form>
        {section && <Settings section={section} values={draft} type={type} onClose={() => setSection(undefined)}
            onApply={next => { change(section, next); setSection(undefined) }} />}
        {addGroup && <CreateGroup groups={data.groups} onChange={onGroups} onClose={() => setAddGroup(false)}
            onCreated={id => { change('group_id', [...strings(draft.group_id), id]); setAddGroup(false) }} />}
    </Drawer>
}


function CreateGroup({ groups, onChange, onClose, onCreated }: {
    groups: Choices, onChange: (items: Choices) => void, onClose: () => void, onCreated: (id: string) => void,
}) {
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [dirty, setDirty] = useState(false)
    const [stale, setStale] = useState(false)
    const active = useRef<AbortController | null>(null)
    useEffect(() => () => active.current?.abort(), [])
    useUnsavedChanges(dirty || busy)

    async function save(name: string) {
        if (stale || active.current) return
        if ([...groups.values()].includes(name)) return setError(message('groupExists'))
        const controller = new AbortController()
        active.current = controller
        const { signal } = controller
        setBusy(true)
        setError('')
        let saved = false
        try {
            try {
                saved = await adminPost('server/group/save', { name }, signal) === true
            } catch (reason) {
                if (reason instanceof HttpError && reason.status < 500) return setError(failure(reason.status, reason.serverMessage))
            }
            if (signal.aborted) return
            const latest = await loadGroups(signal)
            if (signal.aborted) return
            onChange(latest)
            const candidates = [...latest].filter(([id, label]) => !groups.has(id) && label === name)
            if (candidates.length === 1) onCreated(candidates[0]![0])
            else {
                setStale(true)
                setError(message(saved ? 'ambiguous' : 'unknown'))
            }
        } catch {
            if (!signal.aborted) {
                setStale(true)
                setError(message(saved ? 'reload' : 'unknown'))
            }
        } finally {
            active.current = null
            if (!signal.aborted) setBusy(false)
        }
    }

    return <GroupDialog busy={busy} disabled={stale} onDirtyChange={setDirty}
        onClose={onClose} onSave={save} feedback={error && <div role="alert" className="text-danger">{error}</div>} />
}
