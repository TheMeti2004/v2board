import { useRef, useState } from 'react'
import { tr } from '../../api'
import { AdminModal } from '../../components/GroupDialog'
import { previewLabels } from '../../locales/preview'
import { message } from '../Plans/messages'
import { useUnsavedChanges } from '../Plans/usePlanActions'
import type { NodeType, Values } from './model'

const titles = {
    networkSettings: '编辑协议配置', network_settings: '编辑协议配置', padding_scheme: '编辑填充方案',
    tlsSettings: '编辑TLS配置', tls_settings: '编辑安全性配置', encryption_settings: '编辑加密配置',
}
export type Section = keyof typeof titles
interface Props {
    section: Section
    type: NodeType
    values: Values
    onApply: (value: unknown) => void
    onClose: () => void
}

export function Settings({ section, type, values, onApply, onClose }: Props) {
    const { t } = window.adminI18n
    const source = values[section]
    const json = ['networkSettings', 'network_settings', 'padding_scheme'].includes(section)
    const raw = typeof source === 'string' ? source : source ? JSON.stringify(source, null, 2) : ''
    const [text, setText] = useState(raw)
    const [draft, setDraft] = useState<Values>(() => source && typeof source === 'object' ? source as Values : {})
    const [error, setError] = useState('')
    const form = useRef<HTMLFormElement>(null)
    const [dirty, setDirty] = useState(false)
    useUnsavedChanges(dirty)
    const tls = Number(values.tls)
    const certificates = type === 'v2node' && tls === 1

    function apply() {
        if (!form.current?.reportValidity()) return
        if (!json) return onApply(draft)
        if (!text.trim()) return onApply(null)
        try {
            const parsed: unknown = JSON.parse(text)
            if (!parsed || typeof parsed !== 'object') throw new TypeError()
            onApply(parsed)
        } catch {
            setError(tr('Enter a JSON object or array.', 'یک شیء یا آرایهٔ JSON وارد کنید.', '请输入 JSON 对象或数组。'))
            form.current?.querySelector('textarea')?.focus()
        }
    }

    function change(name: string, value: string) {
        setDraft({ ...draft, [name]: value || null })
        setDirty(true)
    }
    function input(name: string, label: string, hint = '', secret = false, required = false) {
        return <div className="form-group">
            <label htmlFor={'setting-' + name}>{label}</label>
            <input id={'setting-' + name} name={section + '.' + name} value={String(draft[name] ?? '')}
                required={required} type={secret ? 'password' : 'text'} autoComplete={secret ? 'new-password' : 'off'}
                readOnly={name === 'pinned_peer_cert_sha256'} placeholder={hint} className="ant-input" dir="ltr"
                onChange={event => change(name, event.currentTarget.value)} />
        </div>
    }
    function select(name: string, label: string, options: Record<string, string>, fallback = '') {
        const value = String(draft[name] ?? fallback)
        return <div className="form-group">
            <label htmlFor={'setting-' + name}>{label}</label>
            <select id={'setting-' + name} name={section + '.' + name} className="ant-input" value={value}
                onChange={event => change(name, event.currentTarget.value)}>
                {!Object.hasOwn(options, value) && <option value={value}>{value}</option>}
                {Object.entries(options).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
            </select>
        </div>
    }
    function flag(name: string, label: string) {
        const checked = !!Number(draft[name])
        return <div className="form-group">
            <label htmlFor={'setting-' + name}>{label}</label>
            <button type="button" className={'ant-switch' + (checked ? ' ant-switch-checked' : '')}
                id={'setting-' + name} name={section + '.' + name} role="switch" aria-checked={checked}
                onClick={() => change(name, checked ? '0' : '1')} />
        </div>
    }

    const serverName = t('服务器名称指示(sni)')
    const generated = t('留空自动生成')
    const privateKey = tr('Private key', 'کلید خصوصی', '私钥')
    return <AdminModal kind="node" title={t(titles[section])} submit={previewLabels().apply}
        feedback={error && <div role="alert" className="text-danger">{error}</div>} disabled={false}
        busy={false} onSubmit={apply} onClose={() => { if (!dirty || window.confirm(message('unsaved'))) onClose() }}>
        <form ref={form} autoComplete="off" onSubmit={event => { event.preventDefault(); apply() }}>
            {json && <div className="form-group">
                <label htmlFor="node-json">{section === 'padding_scheme' ? t('编辑填充方案') : t('协议详细配置')}</label>
                <textarea className="ant-input text-monospace" id="node-json" name={section} value={text} dir="ltr"
                    rows={12} spellCheck={false} aria-invalid={!!error}
                    onChange={event => { setText(event.currentTarget.value); setError(''); setDirty(true) }} />
            </div>}
            {section === 'tlsSettings' && <>
                {input('serverName', serverName, t('不使用请留空'))}
                {flag('allowInsecure', t('允许不安全'))}
            </>}
            {section === 'tls_settings' && <>
                {input('server_name', serverName, tls === 2 ? t('REALITY必填，与后端保持一致') : '', false, tls === 2)}
                {certificates && <>
                    {select('cert_mode', t('证书模式Cert Mode'), { self: t('自签名'), remote: t('自签名(面板下发)'),
                        http: t('HTTP申请'), dns: t('DNS申请'), none: t('无证书(关闭TLS)') }, 'self')}
                    {draft.cert_mode === 'dns' && <>
                        {input('provider', t('DNS解析提供商Provider '))}
                        {input('dns_env', tr('DNS environment', 'متغیرهای محیطی DNS', 'DNS 环境变量'), '', true)}
                    </>}
                    {draft.cert_mode !== 'none' && <>
                        {input('cert_file', t('证书公钥文件地址Cert File Path'), t('留空在/etc/v2node/目录自动生成'))}
                        {input('key_file', t('证书私钥文件地址Key File Path'), t('留空在/etc/v2node/目录自动生成'))}
                    </>}
                    {draft.cert_mode === 'remote' && input('pinned_peer_cert_sha256', 'pinnedPeerCertSha256', t('自动生成'))}
                </>}
                {tls === 2 && <>
                    {input('dest', tr('Destination', 'مقصد', '目标地址'), t('REALITY目标地址,默认使用SNI'))}
                    {input('server_port', t('服务端口'), t('REALITY目标端口,默认443'))}
                    {select('xver', 'Xver', { 0: '0', 1: '1', 2: '2' }, '0')}
                    {input('private_key', privateKey, generated, true)}
                    {input('public_key', tr('Public key', 'کلید عمومی', '公钥'), generated)}
                    {input('short_id', 'Short ID', generated)}
                </>}
                {select('fingerprint', tr('TLS fingerprint', 'اثر انگشت TLS', 'TLS 指纹'), {
                    '': t('TLS指纹默认Chrome'), chrome: 'Chrome', firefox: 'Firefox', safari: 'Safari', ios: 'iOS',
                    android: 'Android', edge: 'Edge', '360': '360', qq: 'QQ',
                })}
                {certificates && flag('reject_unknown_sni', tr('Reject unknown SNI', 'رد SNI ناشناس', '拒绝未知 SNI'))}
                {flag('allow_insecure', t('允许不安全'))}
                {select('ech', 'ECH (Encrypted Client Hello)', { '': t('无'), cloudflare: 'Cloudflare', custom: t('自定义 SNI') })}
                {draft.ech === 'cloudflare' && <p>{t('✓ Cloudflare 托管 ECH，密钥由 Cloudflare 自动管理，客户端从 DNS 自动获取配置，服务端无需配置')}</p>}
                {draft.ech === 'custom' && <>
                    {input('ech_server_name', t('ECH Server Name (伪装域名/外层SNI)'), t('必填'), false, true)}
                    {input('ech_key', t('ECH Key (服务端私钥)'), generated, true)}
                    {input('ech_config', t('ECH Config (客户端配置)'), generated)}
                </>}
            </>}
            {section === 'encryption_settings' && <>
                {select('mode', tr('Mode', 'حالت', '模式'), { native: 'native', xorpub: 'xorpub', random: 'random' }, 'native')}
                {select('rtt', 'RTT', { '0rtt': '0rtt', '1rtt': '1rtt' }, '0rtt')}
                {draft.rtt !== '1rtt' && input('ticket', tr('Ticket duration', 'زمان اعتبار بلیت', '票据时长'), t('最长允许时间'))}
                {input('server_padding', tr('Server padding', 'پُرکنندهٔ سرور', '服务端填充'))}
                {input('private_key', privateKey, generated, true)}
                {input('client_padding', tr('Client padding', 'پُرکنندهٔ کلاینت', '客户端填充'))}
                {input('password', tr('Password', 'رمز عبور', '密码'), generated, true)}
            </>}
        </form>
    </AdminModal>
}
