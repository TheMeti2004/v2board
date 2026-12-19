import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it } from 'vitest'

const source = readFileSync('../public/assets/panel-preferences.js', 'utf8')
const locales = {
  'en-US': { name: 'English', dir: 'ltr' }, 'fa-IR': { name: 'فارسی', dir: 'rtl' },
  'zh-CN': { name: '简体中文', dir: 'ltr' }, 'ru-RU': { name: 'Русский', dir: 'ltr' },
}
const display = { timeZone: 'UTC', dateFormat: 'YMD', hourCycle: 'h23', calendar: 'gregory' }
const features = { language: true, display: true, account: true }
const policy = {
  version: 1, panel: 'user', features, readLegacy: false, locales,
  enabled: Object.keys(locales), default: 'en-US', display,
}
const userKey = 'v2board.user.language.v1'
const adminKey = 'v2board.admin.language.v1'

function load(preferences: unknown, store: Map<string, string> | null = new Map(),
              cookie: string | null = '', languages = ['fa-IR']) {
  const window: { settings: { preferences: unknown }, panelPreferences?: Window['panelPreferences'] } = {
    settings: { preferences },
  }
  Object.defineProperty(window, 'localStorage', {
    get() {
      if (!store) throw Error('Storage blocked')
      return { getItem: (key: string) => store.get(key) ?? null, setItem: store.set.bind(store) }
    },
  })
  const document = { get cookie() {
    if (cookie === null) throw Error('Cookies blocked')
    return cookie
  } }
  runInNewContext(source, { window, document, navigator: { languages, language: languages[0] } })
  return window.panelPreferences!
}

it('allows an old bootstrap and ignores unsupported contracts', () => {
  for (const value of [undefined, {}, { ...policy, version: 2 }, { ...policy, panel: 'other' },
    { ...policy, enabled: [] }, { ...policy, locales: null }]) expect(load(value)).toBeUndefined()
})

it('never invents a manual preference on a fresh visit or reads legacy values on a new install', () => {
  const store = new Map([['umi_locale', 'zh-CN']])
  const api = load(policy, store, 'i18n=fa-IR')
  expect(api.language()).toMatchObject({ locale: 'en-US', mode: 'site', dir: 'ltr' })
  for (const [code, meta] of Object.entries(locales)) {
    expect(api.language()?.names[code]).toBe(meta.name)
    expect(load({ ...policy, default: code }).language()).toMatchObject({ locale: code, dir: meta.dir })
  }
  expect(store.size).toBe(1)
  expect(api.display()).toEqual(display)
})

it('keeps guest choices separate and never revives an old cookie after reset', () => {
  const store = new Map([['umi_locale', 'ru-RU'], ['v2board.admin.locale', 'fa-IR']])
  const upgraded = { ...policy, readLegacy: true }
  const user = load(upgraded, store, 'x=1; i18n=zh-CN')
  const admin = load({ ...upgraded, panel: 'admin' }, store, 'i18n=zh-CN')
  expect(user.language()).toMatchObject({ locale: 'zh-CN', mode: 'legacy' })
  expect(admin.language()).toMatchObject({ locale: 'fa-IR', mode: 'legacy' })
  for (const cookie of ['i18n=zh-TW', 'i18n=%zz', '', null]) {
    expect(load(upgraded, store, cookie).language()?.locale).toBe('ru-RU')
  }
  expect(store.size).toBe(2)
  expect(user.chooseLanguage('fa-IR')).toBe(true)
  expect(admin.chooseLanguage('ru-RU')).toBe(true)
  expect(user.language()).toMatchObject({ locale: 'fa-IR', mode: 'manual' })
  expect(user.chooseLanguage('site')).toBe(true)
  expect(load(upgraded, store, 'i18n=zh-CN').language()).toMatchObject({ locale: 'en-US', mode: 'site' })
  expect(admin.language()?.locale).toBe('ru-RU')
  expect([...store]).toEqual([['umi_locale', 'ru-RU'], ['v2board.admin.locale', 'fa-IR'],
    [userKey, 'site'], [adminKey, 'ru-RU']])
})

it('uses exact enabled browser codes only on explicit auto and filters untranslated dictionaries', () => {
  const store = new Map<string, string>()
  const site = { ...policy, default: 'fa-IR', enabled: ['fa-IR', 'ru-RU', 'en-US'] }
  const api = load(site, store, '', ['zh-CN', 'en-GB', 'ru-RU'])
  expect(api.language()?.locale).toBe('fa-IR')
  expect(api.chooseLanguage('auto')).toBe(true)
  expect(api.language()).toMatchObject({ locale: 'ru-RU', mode: 'auto' })
  expect(api.language(['en-US', 'fa-IR'])).toMatchObject({
    locale: 'fa-IR', mode: 'auto', names: { 'fa-IR': 'فارسی', 'en-US': 'English' },
  })
  expect(load(site, store, '', ['ru', 'en-GB', 'zh-TW']).language()?.locale).toBe('fa-IR')
  for (const bad of ['zh-CN', 'fa', 'constructor', 'fa-ir', '']) expect(api.chooseLanguage(bad)).toBe(false)
  expect(store.get(userKey)).toBe('auto')
  store.set(userKey, 'invalid')
  expect(load({ ...site, readLegacy: true }, store, 'i18n=ru-RU').language()?.locale).toBe('fa-IR')
})

it('can resolve without storage and reports a failed save', () => {
  const api = load({ ...policy, readLegacy: true }, null, null)
  expect(api.language()).toMatchObject({ locale: 'en-US', mode: 'site' })
  expect(api.chooseLanguage('fa-IR')).toBe(false)
  expect(load({ ...policy, readLegacy: true }, null, 'i18n=fa-IR').language()?.locale).toBe('fa-IR')
})

it('keeps personal settings per panel and per call, including an explicit reset to site', () => {
  const store = new Map([[userKey, 'fa-IR']])
  const api = load(policy, store)
  const person = { panel: 'user', language: 'ru-RU', display: {
    timeZone: 'Asia/Tehran', dateFormat: 'DMY', hourCycle: 'h12',
  } } as const
  const other = { ...person, panel: 'admin' } as const
  expect(api.language(undefined, person)?.locale).toBe('ru-RU')
  expect(api.language(undefined, { panel: 'user', language: null })?.locale).toBe('en-US')
  expect(api.language(undefined, { panel: 'user' })?.locale).toBe('fa-IR')
  expect(api.language(undefined, other)?.locale).toBe('fa-IR')
  expect(api.display(person)).toEqual({ ...display, ...person.display })
  expect(api.display(other)).toEqual(display)
  expect(api.display()).toEqual(display)
  expect(api.language()?.locale).toBe('fa-IR')
  expect([...store]).toEqual([[userKey, 'fa-IR']])
  const disabled = load({ ...policy, features: { ...features, account: false } }, store)
  expect(disabled.language(undefined, person)?.locale).toBe('fa-IR')
  expect(disabled.display(person)).toEqual(display)
})

it('preserves upgrade clocks until an explicit named zone and rejects fixed offsets', () => {
  const api = load({ ...policy, readLegacy: true, display: { ...display, preserveLegacy: true } })
  expect(api.display()).toBeNull()
  for (const timeZone of ['+03:30', 'Etc/GMT+3', 'PST', 'Mars/Base', '']) {
    expect(api.display({ panel: 'user', display: { timeZone } })).toBeNull()
  }
  expect(api.display({ panel: 'user', display: { timeZone: 'UTC' } })).toEqual(display)
  const site = load({ ...policy, display: { ...display, timeZone: 'America/New_York' } })
  expect(site.display({ panel: 'user', display: { timeZone: 'invalid', dateFormat: 'MDY' } }))
    .toEqual({ ...display, timeZone: 'America/New_York', dateFormat: 'MDY' })
})

it('can roll back language and clock independently without removing stored preferences', () => {
  const store = new Map([[userKey, 'ru-RU']])
  const clock = load({ ...policy, features: { ...features, language: false } }, store)
  expect(clock.language()).toBeNull()
  expect(clock.chooseLanguage('site')).toBe(false)
  expect(clock.display()).toEqual(display)
  const language = load({ ...policy, features: { ...features, display: false } }, store)
  expect(language.display()).toBeNull()
  expect(language.language()?.locale).toBe('ru-RU')
})
