interface PanelDisplay {
  timeZone: string
  calendar: 'gregory'
  dateFormat: 'YMD' | 'DMY' | 'MDY'
  hourCycle: 'h12' | 'h23'
}

interface AccountPreferences {
  panel: 'admin' | 'user'
  language?: string | null
  display?: { [K in Exclude<keyof PanelDisplay, 'calendar'>]?: PanelDisplay[K] | null }
}

interface Window {
  panelAccount?: {
    trigger(h: typeof import('react').createElement): import('react').ReactElement | null
    pick(code: string): boolean
  }
  panelTime: {
    current(): PanelDisplay | null
    operational(): string | undefined
    zone(): string
    wall(seconds: number, zone?: string): string
    dayBounds(seconds: number, zone?: string): [number, number]
    candidates(input: string, zone?: string): {seconds: number, label: string}[]
    format(seconds: number, kind?: 'full' | 'minute' | 'date' | 'report', display?: PanelDisplay | null): string
  }
  createTimeField(runtime: typeof import('react')): import('react').ComponentType<
    Omit<import('react').InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
      value: string, onValue: (value: string) => void
    }
  >
  mountLanguageSettings?: (host: HTMLElement, onDirty: (dirty: boolean) => void) => () => void
  panelPreferences?: {
    language(translated?: string[], account?: AccountPreferences): {
      locale: string
      mode: 'manual' | 'auto' | 'site' | 'legacy'
      dir: 'ltr' | 'rtl'
      names: Record<string, string>
    } | null
    chooseLanguage(value: string): boolean
    display(account?: AccountPreferences): PanelDisplay | null
  }
  settings: {
    preferences?: { locales: Record<string, { name: string; dir: 'ltr' | 'rtl' }> }
    articleLanguages?: string[]
    title: string
    description?: string
    homepage?: string
    i18n?: Record<string, Record<string, string>>
    secure_path: string
    version: string
    logo: string
    background_url?: string | null
    theme: { sidebar: string; header: string; color: string }
  }
  adminI18n: {
    t(key: string): string
    locale: 'fa-IR' | 'zh-CN' | 'en-US' | 'ru-RU'
    rtl: boolean
    picker(h: typeof import('react').createElement): import('react').ReactElement
  }
}
