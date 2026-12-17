import { t } from '../i18n'

interface Props {
  page: 'register' | 'forget' | 'profile'
  busy: boolean
  mismatch: boolean
  clearMismatch: () => void
}

// Keep the values in the form. Only the validation flag belongs in React state.
export function PasswordFields({ page, busy, mismatch, clearMismatch }: Props) {
  const profile = page === 'profile'
  const fresh = page !== 'register'
  const fields = [
    { name: profile ? 'new_password' : 'password', field: profile ? 'new' : 'password', key: fresh ? '新密码' : '密码' },
    { name: profile ? 're_password' : 'confirmation', field: profile ? 'repeat' : 'confirm', key: fresh ? '确认新密码' : '确认密码' },
  ]
  if (profile) fields.unshift({ name: 'old_password', field: 'old', key: '旧密码' })

  return fields.map(({ name, field, key }, index) => {
    const id = page + '-' + field
    const invalid = mismatch && index === fields.length - 1
    return <div key={id} className="form-group">
      <label htmlFor={id}>{t(key)}</label>
      <input type="password" id={id} name={name} dir="ltr" required
        data-testid={profile ? id + '-password' : id}
        autoComplete={field === 'old' ? 'current-password' : 'new-password'}
        className={profile ? 'form-control' : 'form-control form-control-alt'}
        placeholder={t(key)} readOnly={profile && busy} disabled={!profile && busy}
        onChange={field !== 'old' && mismatch ? clearMismatch : undefined}
        aria-invalid={invalid || undefined} aria-describedby={invalid ? id + '-error' : undefined} />
      {invalid && <div role="alert" id={id + '-error'} className="password-error">
        {t(fresh ? '两次新密码输入不同' : '两次密码输入不同')}
      </div>}
    </div>
  })
}
