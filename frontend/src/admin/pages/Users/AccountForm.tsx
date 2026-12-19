import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react'
import { adminDownload, adminGet } from '../../api'
import { AdminModal } from '../../components/GroupDialog'
import { Drawer } from '../../components/Records'
import { useUnsavedChanges } from '../Plans/usePlanActions'
import { verify, write, type Actions } from './Actions'
import { TimeField } from '../../components/TimeField'
import { gigabyte, type Account, type Option } from './accounts'

interface Props { user?: Pick<Account, 'id'>, plans: Option[], actions: Actions }

export function AccountForm({ user, plans, actions }: Props) {
    const { t } = window.adminI18n
    const [account, setAccount] = useState<Account>()
    const [editedExpiry, setExpiry] = useState<string>()
    const expiry = editedExpiry ?? String(account?.expired_at ?? '')
    const [unit, setUnit] = useState('')
    const [failed, setFailed] = useState(false)
    const [dirty, setDirty] = useState(false)
    const [prefix, setPrefix] = useState('')
    const [count, setCount] = useState('')
    const form = useRef<HTMLFormElement>(null)
    useUnsavedChanges(dirty || actions.busy)
    useEffect(() => {
        if (!user) return
        const controller = new AbortController()
        adminGet<{ site: { currency_symbol: string } }>('config/fetch', { key: 'site' }, controller.signal)
            .then(({ site }) => { if (!controller.signal.aborted) setUnit(site.currency_symbol ?? '') })
            .catch(() => { /* Keep the monetary field usable if the optional symbol is unavailable. */ })
        adminGet<Account>('user/getUserInfoById', { id: user.id }, controller.signal).then(result => {
            if (controller.signal.aborted) return
            if (result.id !== user.id || (result.invite_user_id && !result.invite_user?.email)) setFailed(true)
            else setAccount(result)
        }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
        return () => controller.abort()
    }, [user])

    function submit() {
        if (!form.current?.reportValidity() || (user && !account)) return
        const data = new FormData(form.current)
        const value = (name: string) => String(data.get(name) ?? '')
        if (expiry && !Number.isSafeInteger(Number(expiry))) return
        const common = {
            expired_at: expiry ? Number(expiry) : null,
            plan_id: value('plan_id') ? Number(value('plan_id')) : null,
            ...(value('password') && { password: value('password') }),
        }
        if (!account) {
            const payload = { ...common, email_suffix: value('email_suffix') }
            actions.run(signal => count
                ? adminDownload('user/generate', { ...payload, generate_count: Number(count) }, 'accounts.csv', signal)
                : write('generate', { ...payload, email_prefix: prefix }, signal))
            return
        }
        const changes: Record<string, unknown> = {
            ...common, id: account.id, email: value('email').trim(),
            invite_user_email: value('invite_user_email').trim() || null,
            is_staff: Number(data.has('is_staff')), is_admin: Number(data.has('is_admin')),
            remarks: value('remarks') || null,
        }
        for (const key of ['commission_rate', 'discount', 'speed_limit', 'device_limit', 'banned', 'commission_type']) {
            changes[key] = value(key) === '' ? null : Number(value(key))
        }
        // Never round untouched byte counters back from the two-decimal display.
        for (const key of ['u', 'd', 'transfer_enable', 'balance', 'commission_balance'] as const) {
            const factor = key.endsWith('balance') ? 100 : gigabyte
            const displayed = (account[key] / factor).toFixed(2)
            if (Number(value(key)) !== Number(displayed)) changes[key] = Math.round(Number(value(key)) * factor)
        }
        actions.run(async signal => {
            await verify(account, signal)
            await write('update', changes, signal)
        })
    }

    function field(name: string, label: string, props: InputHTMLAttributes<HTMLInputElement>, unit?: string) {
        const input = <input id={'user-' + name} name={name} className="ant-input" {...props} />
        return <div className="form-group">
            <label htmlFor={'user-' + name}>{t(label)}{unit && <span className="sr-only"> ({unit})</span>}</label>
            {unit !== undefined ? <span className="ant-input-group">
                {input}
                {unit && <span className="ant-input-group-addon">{unit}</span>}
            </span> : input}
        </div>
    }
    function select(name: string, label: string, selected: number | null, options: string[]) {
        return <div className="form-group">
            <label htmlFor={name}>{t(label)}</label>
            <select className="ant-input" id={name} name={name} defaultValue={selected ?? ''}>
                {options.map((text, index) => <option key={text} value={index}>{t(text)}</option>)}
            </select>
        </div>
    }
    const password = field('password', '密码', {
        type: 'password', autoComplete: 'new-password', minLength: user ? 8 : undefined,
        placeholder: t(user ? '如需修改密码请输入' : '留空则密码与邮箱相同'),
    })
    const subscription = <>
        <div className="form-group">
            <label htmlFor="user-expired_at">{t('到期时间')}</label>
            <TimeField id="user-expired_at" className="ant-input" name="expired_at" value={expiry} onValue={setExpiry} />
        </div>
        <div className="form-group">
            <label htmlFor="plan_id">{t('订阅计划')}</label>
            <select className="ant-input" id="plan_id" name="plan_id" defaultValue={account?.plan_id ?? ''}>
                <option value="">{t('无')}</option>
                {plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
            </select>
        </div>
    </>
    const props = { ref: form, autoComplete: 'off', onChange: () => setDirty(true) }
    if (!user) return <AdminModal {...actions} kind="confirm" title={t('创建用户')} submit={t('生成')} onSubmit={submit}>
        <form {...props} onSubmit={event => { event.preventDefault(); submit() }}>
            <fieldset disabled={actions.disabled}>
                <div className="form-group">
                    <label htmlFor={count ? 'email_suffix' : 'email_prefix'}>{t('邮箱')}</label>
                    <div className="d-flex align-items-center" dir="ltr">
                        {!count && <input className="ant-input" id="email_prefix" value={prefix}
                            placeholder={t('账号（批量生成请留空）')} pattern="(?!0$)[^@\s]+" onChange={event => setPrefix(event.target.value)} />}
                        <span className="px-2">@</span>
                        <input className="ant-input" id="email_suffix" name="email_suffix" aria-label={t('域')}
                            placeholder={t('域')} pattern="[^@\s]+" required />
                    </div>
                </div>
                {password}
                {subscription}
                {!prefix && field('generate_count', '生成数量', {
                    type: 'number', min: 1, max: 500, required: true, value: count,
                    placeholder: t('如果为批量生成请输入生成数量'), onChange: event => setCount(event.target.value),
                })}
            </fieldset>
        </form>
    </AdminModal>

    const unlimited = { type: 'number', min: 0, placeholder: t('留空则不限制') }
    const ratio = { type: 'number', min: 0, max: 100 }
    return <Drawer title={t('用户管理')} busy={actions.busy} onClose={actions.onClose} footer={<>
        {actions.feedback}
        <button type="button" className="ant-btn" onClick={actions.onClose} disabled={actions.busy}>{t('取消')}</button>
        <button type="submit" form="edit-user" className="ant-btn ant-btn-primary" disabled={actions.disabled || !account}>
            {t(actions.busy ? '正在加载' : '提交')}
        </button>
    </>}>
        {!account ? <div role={failed ? 'alert' : 'status'}>{t(failed ? '请求失败' : '正在加载')}</div> :
            <form {...props} id="edit-user" onSubmit={event => { event.preventDefault(); submit() }}>
                <fieldset disabled={actions.disabled}>
                    {field('email', '邮箱', { type: 'email', required: true, defaultValue: account.email })}
                    {field('invite_user_email', '邀请人邮箱', { type: 'email', defaultValue: account.invite_user?.email })}
                    {password}
                    <div className="row">
                        {(['balance', 'commission_balance', 'u', 'd'] as const).map((name, i) =>
                            <div key={name} className="col-md-6">
                                {field(name, ['余额', '推广佣金', '已用上行', '已用下行'][i]!, {
                                    type: 'number', step: '0.01', min: i < 2 ? undefined : 0, required: true,
                                    defaultValue: (account[name] / (i < 2 ? 100 : gigabyte)).toFixed(2),
                                }, i < 2 ? unit : 'GB')}
                            </div>)}
                    </div>
                    {field('transfer_enable', '流量', { type: 'number', step: '0.01', min: 0, required: true,
                        defaultValue: (account.transfer_enable / gigabyte).toFixed(2) }, 'GB')}
                    {field('device_limit', '设备数限制', { ...unlimited, defaultValue: account.device_limit ?? '' })}
                    {subscription}
                    {select('banned', '账户状态', account.banned, ['正常', '封禁'])}
                    {select('commission_type', '推荐返利类型', account.commission_type, ['跟随系统设置', '循环返利', '首次返利'])}
                    {field('commission_rate', '推荐返利比例', { ...ratio, defaultValue: account.commission_rate ?? '',
                        placeholder: t('请输入推荐返利比例(为空则跟随站点设置返利比例)') }, '%')}
                    {field('discount', '专享折扣比例 ', { ...ratio, defaultValue: account.discount ?? '',
                        title: t('设置后该用户购买任何订阅将始终享受该折扣') }, '%')}
                    {field('speed_limit', '限速', { ...unlimited, defaultValue: account.speed_limit ?? '' }, 'Mbps')}
                    {(['is_admin', 'is_staff'] as const).map(name => <div key={name} className="form-group">
                        <label htmlFor={name}>{t(name === 'is_admin' ? '是否管理员' : '是否员工')}</label>
                        <div><input id={name} type="checkbox" name={name} role="switch" defaultChecked={!!Number(account[name])} /></div>
                    </div>)}
                    <label htmlFor="remarks">{t('备注')}</label>
                    <textarea id="remarks" name="remarks" className="ant-input" rows={4} defaultValue={account.remarks ?? ''} />
                </fieldset>
            </form>}
    </Drawer>
}
