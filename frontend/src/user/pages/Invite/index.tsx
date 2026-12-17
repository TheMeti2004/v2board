import { useEffect, useRef, useState, type FormEvent } from 'react'
import { showModal } from '../../../shared/dialog'
import { EmptyState } from '../../../shared/EmptyState'
import { get, post } from '../../api'
import { rtl, t } from '../../i18n'
import { useAccount, type Account } from '../../layout/Account'
import { useSection } from '../../useSection'
import { formatPrice } from '../Plans/model'
import { inviteText, label } from './messages'
import { commission, readHistory, readInvites, readSettings, refusal, transferAmount } from './model'
import './invite.css'

type Action = 'transfer' | 'withdraw'
type Operation = Action | 'generate' | 'refresh'
const pendingKey = 'v2board:invite:pending'
const pageSizes = [10, 50, 100, 150]
const modalWidth = 520

function useHistory() {
  const [query, setQuery] = useState({ page: 1, size: 10 })
  const [result, setResult] = useState<Awaited<ReturnType<typeof readHistory>>>()
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    const request = new AbortController()
    const { signal } = request
    readHistory(query.page, query.size, signal).then(data => {
      if (signal.aborted) return
      const last = Math.max(1, Math.ceil(data.total / query.size))
      if (query.page > last) return setQuery({ ...query, page: last })
      setResult(data)
      setLoading(false)
    }).catch(() => {
      if (!signal.aborted) {
        setFailed(true)
        setLoading(false)
      }
    })
    return () => request.abort()
  }, [query])
  function change(page: number, size = query.size) {
    if (loading) return
    setFailed(false)
    setLoading(true)
    setQuery({ page, size })
  }
  const count = Math.ceil((result?.total ?? 0) / query.size)
  const start = Math.max(1, Math.min(query.page - 2, count - 4))
  const pages = Array.from({ length: Math.min(5, count) }, (_, index) => start + index)
  return { ...query, rows: result?.rows, count, pages, loading, failed, change }
}

function retry(reload: () => void) {
  return <div role="alert" className="alert alert-danger mb-0">{t('error')}{' '}
    <button type="button" className="btn btn-link alert-link" onClick={reload}>{t('retry')}</button>
  </div>
}

export function Invite() {
  const account = useAccount()
  const settings = useSection('user/comm/config', readSettings)
  const invites = useSection('user/invite/fetch', readInvites)
  const history = useHistory()
  const config = settings.data
  const stats = invites.data
  const [balance, setBalance] = useState(() => commission(account.commission_balance))
  const [action, setAction] = useState<Action>()
  const [busy, setBusy] = useState<Operation>()
  const [unresolved, setUnresolved] = useState(() => sessionStorage.getItem(pendingKey))
  const [notice, setNotice] = useState<{ message: string, success?: boolean }>()
  const [manualLink, setManualLink] = useState('')
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('')
  const [recipient, setRecipient] = useState('')
  const [error, setError] = useState('')
  const [help, setHelp] = useState('')
  const pending = useRef<AbortController | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const quota = config?.limit != null && stats != null && stats.codes.length >= config.limit
  const settingsLoading = !config && !settings.failed
  const invitesLoading = !stats && !invites.failed
  const loading = settingsLoading || invitesLoading || history.loading

  useEffect(() => () => pending.current?.abort(), [])
  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(undefined), 5000)
    return () => clearTimeout(timeout)
  }, [notice])
  useEffect(() => {
    if (!action) return
    const cleanup = showModal(dialog.current)
    dialog.current?.querySelector<HTMLElement>('[required]')?.focus()
    return cleanup
  }, [action])

  function open(next: Action) {
    if (!pending.current && !unresolved && !action) {
      setNotice(undefined)
      setAmount('')
      setMethod('')
      setRecipient('')
      setError('')
      setAction(next)
    }
  }

  function close() {
    if (!pending.current) setAction(undefined)
  }

  async function copy(code: string) {
    const url = location.origin + location.pathname + '#/register?code=' + encodeURIComponent(code)
    setManualLink('')
    try {
      await navigator.clipboard.writeText(url)
      setNotice({ message: t('复制成功'), success: true })
    } catch {
      setManualLink(url)
    }
  }

  async function refresh(signal: AbortSignal) {
    const updated = await get<Account>('user/info', signal)
    const current = commission(updated?.commission_balance)
    if (updated?.email !== account.email || current === null) throw Error('Invalid balance')
    if (!signal.aborted) setBalance(current)
  }

  const minor = transferAmount(amount)
  const transfer = action === 'transfer'
  const invalid = !balance ? label('insufficient') : transfer
    ? minor === null ? label('amount') : minor > balance ? label('insufficient') : ''
    : !config?.methods.length ? label('method') : !config.methods.includes(method) || !recipient.trim() ? t('required') : ''

  async function run(operation: Operation) {
    if (pending.current) return
    if (operation === 'generate' && (!stats || settingsLoading || quota)) return
    const financial = operation === 'transfer' || operation === 'withdraw'
    if (financial && (operation !== action || !config || unresolved || invalid || (!transfer && config.closed))) return
    const controller = new AbortController()
    const { signal } = controller
    pending.current = controller
    setBusy(operation)
    setNotice(undefined)
    setError('')
    try {
      if (operation === 'refresh') {
        await refresh(signal)
        if (!signal.aborted) {
          sessionStorage.removeItem(pendingKey)
          setUnresolved(null)
        }
        return
      }

      // Only remember which result needs checking. Never store or replay a request.
      if (financial) sessionStorage.setItem(pendingKey, operation)
      const saved = operation === 'generate' ? await get<boolean>('user/invite/save', signal)
        : operation === 'transfer' ? await post<boolean>('user/transfer', { transfer_amount: minor }, signal)
        : await post<boolean>('user/ticket/withdraw', { withdraw_method: method, withdraw_account: recipient.trim() }, signal)
      if (signal.aborted) return
      if (saved !== true) throw Error('Unconfirmed change')
      if (financial) sessionStorage.removeItem(pendingKey)
      if (operation === 'withdraw') {
        setAction(undefined)
        location.hash = '/ticket'
      } else if (operation === 'transfer') {
        // A failed read after a confirmed transfer can only be retried as a read.
        await refresh(signal).catch(() => { if (!signal.aborted) setBalance(null) })
        if (signal.aborted) return
        setAction(undefined)
        setNotice({ message: label('transferred'), success: true })
      } else {
        setNotice({ message: label('created'), success: true })
        invites.reload()
      }
    } catch (reason) {
      if (signal.aborted) return
      const message = refusal(reason, config?.currency ?? '')
      if (operation === 'refresh') setBalance(null)
      else if (operation === 'generate') {
        setNotice({ message: message ?? t('unknown') })
        if (!message) invites.reload()
      } else if (message) {
        sessionStorage.removeItem(pendingKey)
        setError(message)
      } else {
        setUnresolved(operation)
        setAction(undefined)
      }
    } finally {
      pending.current = null
      if (!signal.aborted) setBusy(undefined)
    }
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (action) void run(action)
  }

  function stat(id: string, value: string, hint?: string) {
    const active = help === id
    return <div className="d-flex invite-stat">
      <div>{inviteText(id)}{hint && <span className="invite-help" onMouseLeave={() => setHelp('')}>
        {' '}<button type="button" className="p-0 border-0 bg-transparent" aria-label={inviteText(hint)}
          onMouseEnter={() => setHelp(id)} onFocus={() => setHelp(id)} onBlur={() => setHelp('')}
          onClick={() => setHelp(id)} onKeyDown={event => { if (event.key === 'Escape') setHelp('') }}>
          <i className="far fa-question-circle" aria-hidden="true" />
        </button>
        {active && <span className="ant-tooltip ant-tooltip-placement-topLeft" role="tooltip">
          <span className="ant-tooltip-inner d-block">{inviteText(hint)}</span>
        </span>}
      </span>}</div>
      <bdi dir="ltr">{value}</bdi>
    </div>
  }

  const rate = config?.levels && stats
    ? config.levels.map(level => Number((level * stats.rate / 100).toFixed(4)) + '%').join(', ')
    : stats?.rate + '%'
  const financialDisabled = !!busy || !!unresolved || balance === null
  const showValidation = !balance || (transfer ? amount !== '' : !config?.methods.length)
  const dialogError = error || (showValidation && invalid)
  const block = 'block block-rounded js-appear-enabled'
  const loadingBlock = block + ' block-mode-loading'
  const spinner = <span className="sr-only" role="status">{t('loading')}</span>

  return <div className="content content-full user-invite" data-testid={loading ? undefined : 'user-invite'}>
    {notice && <div className="ant-message" role={notice.success ? 'status' : 'alert'} data-testid="invite-message">
      <div className="ant-message-notice"><div className="ant-message-notice-content">
        <div className={notice.success ? 'ant-message-success' : 'ant-message-error'}>
          <span className="anticon" aria-hidden="true">
            <i className={notice.success ? 'fa fa-check-circle' : 'fa fa-times-circle'} />
          </span>{notice.message}
        </div>
      </div></div>
    </div>}
    <div className="row mb-3 mb-md-0"><div className="col-md-12">
      <div className={settingsLoading || busy === 'refresh' ? loadingBlock : block} aria-busy={settingsLoading || busy === 'refresh'}>
        <div className="block-content pb-3">
          <i className={'fa fa-user-plus fa-2x text-gray-light ' + (rtl ? 'float-left' : 'float-right')} aria-hidden="true" />
          <div className="pb-sm-3">
            <p className="text-muted w-75">{t('我的邀请')}</p>
            <p className="display-4 text-black font-w300 mb-2" data-testid="invite-balance">
              <bdi dir="ltr">{balance === null ? '--.--' : formatPrice(balance)}</bdi>
              <span className={'font-size-h5 text-muted ' + (rtl ? 'mr-4' : 'ml-4')}>{config?.currency}</span>
            </p>
            <span className="text-muted">{inviteText('当前剩余佣金')}</span>
            {settingsLoading && spinner}
            {settings.failed && retry(settings.reload)}
            {balance === null && retry(() => run('refresh'))}
            {config && <div className="pt-3 d-flex flex-wrap invite-actions">
              <button type="button" className="ant-btn ant-btn-primary" disabled={financialDisabled}
                data-testid="invite-transfer" onClick={() => open('transfer')}>
                <span className="anticon" aria-hidden="true"><i className="fa fa-sync" /></span><span>{inviteText('划转')}</span>
              </button>
              {!config.closed && <button type="button" className="ant-btn" disabled={financialDisabled}
                data-testid="invite-withdraw" onClick={() => open('withdraw')}>
                <span className="anticon" aria-hidden="true"><i className="far fa-credit-card" /></span><span>{inviteText('推广佣金提现')}</span>
              </button>}
            </div>}
            {unresolved && <div role="alert" className="alert alert-warning mt-3 mb-0" data-testid="invite-unresolved">
              {t('unknown')}{' '}
              {unresolved === 'withdraw' ? <a href="#/ticket">{t('我的工单')}</a> : <a href="#/order">{t('我的订单')}</a>}
              <button type="button" className="btn btn-link alert-link" onClick={() => run('refresh')}
                data-testid="invite-refresh" disabled={!!busy}>{label('checked')}</button>
            </div>}
          </div>
        </div>
      </div>
    </div></div>
    <div className="row mb-3 mb-md-0"><div className="col-md-12">
      <div className={invitesLoading || settingsLoading ? loadingBlock : block} aria-busy={invitesLoading || settingsLoading}>
        <div className="block-content pb-3">
          {invitesLoading || settingsLoading ? spinner : invites.failed ? retry(invites.reload)
            : stats && <>
              {stat('已注册用户数', stats.registered + label('people'))}
              {config?.levels ? stat('三级分销比例', rate, '您邀请的用户再次邀请用户将按照订单金额乘以分销等级的比例进行分成。')
                : stat('佣金比例', config ? rate : '—')}
              {stat('确认中的佣金', config ? config.symbol + ' ' + stats.pending : '—', '佣金将会在确认后会到达你的佣金账户。')}
              {stat('累计获得佣金', config ? config.symbol + ' ' + stats.earned : '—')}
            </>}
        </div>
      </div>
    </div></div>
    <div className="row mb-3 mb-md-0"><div className="col-md-12">
      <div className={invitesLoading ? loadingBlock : block} aria-busy={invitesLoading}>
        <div className="block-header block-header-default">
          <h3 className="block-title">{t('邀请码管理')}</h3>
          <div className="block-options">
            <button type="button" className="btn btn-primary btn-sm btn-rounded px-3" data-testid="invite-generate"
              onClick={() => run('generate')} disabled={!!busy || !stats || settingsLoading || quota} aria-busy={busy === 'generate'}>
              {busy === 'generate' ? <><i className="fa fa-spinner fa-spin" aria-hidden="true" />{spinner}</> : inviteText('生成邀请码')}
            </button>
          </div>
        </div>
        <div className="block-content p-0">
          {quota && <div className="alert alert-info mb-0" role="status">{label('quota')}</div>}
          {manualLink && <div className="p-3" role="status">
            <label htmlFor="invite-link">{t('复制链接')}</label>
            <input id="invite-link" className="form-control" dir="ltr" readOnly value={manualLink}
              onFocus={event => event.currentTarget.select()} />
          </div>}
          {invites.failed ? retry(invites.reload) : <div className="ant-table">
            <table aria-label={t('邀请码管理')}>
              <thead className="ant-table-thead"><tr>
                <th scope="col">{t('邀请码')}</th><th scope="col">{t('创建时间')}</th>
              </tr></thead>
              <tbody className="ant-table-tbody">
                {stats?.codes.map(row => <tr key={row.code} className="ant-table-row bg-white">
                  <td><bdi dir="ltr">{row.code}</bdi>{' '}
                    <button className="btn btn-link p-0 border-0" type="button"
                      data-testid="invite-copy" onClick={() => copy(row.code)}>{t('复制链接')}</button>
                  </td>
                  <td><bdi dir="ltr">{row.created}</bdi></td>
                </tr>)}
              </tbody>
            </table>
            {stats?.codes.length === 0 && <EmptyState label={t('empty')} />}
          </div>}
        </div>
      </div>
    </div></div>
    <div className="row mb-3 mb-md-0"><div className="col-md-12">
      <div className={history.loading ? loadingBlock : block} aria-busy={history.loading}>
        <div className="block-header block-header-default">
          <h3 className="block-title">{t('佣金发放记录')}</h3>
        </div>
        <div className="block-content p-0 ant-table-wrapper">
          {history.failed ? retry(() => history.change(history.page)) : <div className="ant-table">
            <table aria-label={t('佣金发放记录')}>
              <thead className="ant-table-thead"><tr>
                <th scope="col">{inviteText('发放时间')}</th><th scope="col">{t('佣金')}</th>
              </tr></thead>
              <tbody className="ant-table-tbody">
                {!history.loading && history.rows?.map((row, index) => <tr key={index} className="ant-table-row bg-white">
                  <td><bdi dir="ltr">{row.created}</bdi></td>
                  <td><bdi dir="ltr">{row.amount}</bdi></td>
                </tr>)}
              </tbody>
            </table>
            {history.loading ? spinner : history.rows?.length === 0 && <EmptyState label={t('empty')} />}
          </div>}
          {history.count > 0 && <nav aria-label={t('佣金发放记录')}
            className="ant-table-pagination ant-pagination mini d-flex align-items-center flex-wrap">
            <button className="ant-pagination-prev" type="button" aria-label={label('previous')} data-testid="invite-previous"
              disabled={history.page === 1} onClick={() => history.change(history.page - 1)}>
              <i className={rtl ? 'fa fa-chevron-right' : 'fa fa-chevron-left'} aria-hidden="true" />
            </button>
            {history.pages.map(page => <button key={page} type="button" aria-current={page === history.page ? 'page' : undefined}
              className={'ant-pagination-item' + (page === history.page ? ' ant-pagination-item-active' : '')}
              onClick={() => history.change(page)}>{page}</button>)}
            <button className="ant-pagination-next" type="button" aria-label={label('next')} data-testid="invite-next"
              disabled={history.page >= history.count} onClick={() => history.change(history.page + 1)}>
              <i className={rtl ? 'fa fa-chevron-left' : 'fa fa-chevron-right'} aria-hidden="true" />
            </button>
            <select className="ant-select-selection ant-select-selection--single" data-testid="invite-page-size"
              aria-label={label('pageSize')} value={history.size} onChange={event => history.change(1, Number(event.target.value))}>
              {pageSizes.map(size => <option key={size} value={size}>{size} / {label('page')}</option>)}
            </select>
          </nav>}
        </div>
      </div>
    </div></div>
    <dialog ref={dialog} className="ant-modal-wrap ant-modal-mask w-100 mw-100 mh-100 border-0 p-0 m-0"
      aria-labelledby="invite-title" data-testid="invite-dialog" aria-busy={!!busy}
      onCancel={event => { event.preventDefault(); close() }}
      onClick={event => { if (event.target === event.currentTarget) close() }}>
      {action && config && <form method="dialog" className="ant-modal" style={{ width: modalWidth }} onSubmit={confirm} noValidate>
        <div className="ant-modal-content">
          <button type="button" className="ant-modal-close" onClick={close} disabled={!!busy} aria-label={t('关闭')}>
            <span className="ant-modal-close-x"><i className="fa fa-times" aria-hidden="true" /></span>
          </button>
          <div className="ant-modal-header"><div id="invite-title" className="ant-modal-title">
            {inviteText(transfer ? '推广佣金划转至余额' : '申请提现')}
          </div></div>
          <div className="ant-modal-body">
            {transfer ? <>
              <div className="alert alert-danger d-flex align-items-center" role="alert">
                <i className="fa fa-fw fa-info-circle" aria-hidden="true" />
                <p className={'flex-fill mb-0 ' + (rtl ? 'mr-3' : 'ml-3')}>{inviteText('划转后的余额仅用于{title}消费使用')}</p>
              </div>
              <div className="form-group">
                <label htmlFor="invite-available">{inviteText('当前推广佣金余额')}</label>
                <input className="ant-input form-control" id="invite-available" dir="ltr"
                  disabled value={balance === null ? '--.--' : formatPrice(balance)} />
              </div>
              <div className="form-group">
                <label htmlFor="invite-amount">{inviteText('划转金额')}</label>
                <input className="ant-input form-control" id="invite-amount" data-testid="invite-amount"
                  dir="ltr" inputMode="decimal" autoComplete="off" required readOnly={!!busy}
                  placeholder={inviteText('请输入需要划转到余额的金额')} aria-invalid={!!dialogError}
                  aria-describedby={dialogError ? 'invite-error' : undefined}
                  value={amount} onChange={event => { setAmount(event.target.value); setError('') }} />
              </div>
            </> : <>
              <div className="form-group">
                <label htmlFor="invite-method">{t('提现方式')}</label>
                <select id="invite-method" className="ant-select-selection ant-select-selection--single w-100"
                  data-testid="invite-method" value={method} required disabled={!!busy || !config.methods.length}
                  onChange={event => { setMethod(event.target.value); setError('') }}>
                  <option value="" disabled>{t('请选择提现方式')}</option>
                  {config.methods.map(name => <option key={name} value={name}>{name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label htmlFor="invite-account">{t('提现账号')}</label>
                <input id="invite-account" className="ant-input form-control" data-testid="invite-account"
                  dir="auto" placeholder={t('请输入提现账号')} autoComplete="off" required readOnly={!!busy}
                  value={recipient} onChange={event => { setRecipient(event.target.value); setError('') }} />
              </div>
            </>}
            {dialogError && <div id="invite-error" className="alert alert-danger mb-0" role="alert">{dialogError}</div>}
          </div>
          <div className="ant-modal-footer">
            <button type="button" className="ant-btn" onClick={close} data-testid="invite-cancel" disabled={!!busy}>{t('取消')}</button>
            <button type="submit" className={'ant-btn ant-btn-primary' + (busy ? ' ant-btn-loading' : '')}
              data-testid="invite-confirm" disabled={!!busy || !!invalid}>
              {busy && <span className="anticon" aria-hidden="true"><i className="fa fa-spinner fa-spin" /></span>}
              <span>{t('确认')}</span>
            </button>
          </div>
        </div>
      </form>}
    </dialog>
  </div>
}
