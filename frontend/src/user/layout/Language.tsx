import { languageOptions, locale, setLanguage, t } from '../i18n'

export function Language({auth = false}: {auth?:boolean}) {
  const dark = window.settings.theme.header === 'dark'
  return <label className={auth ? 'user-language font-size-sm text-muted' : 'user-language btn mr-1' + (dark ? ' btn-primary' : '')}>
    <i className={auth ? "si si-globe" : "far fa fa-language"} aria-hidden="true" />
    {auth && <span>{languageOptions[locale]}</span>}
    <select aria-label={t('language')} data-testid="user-language" value={locale}
      onChange={event => setLanguage(event.currentTarget.value)}>
      {Object.entries(languageOptions).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
    </select>
  </label>
}
