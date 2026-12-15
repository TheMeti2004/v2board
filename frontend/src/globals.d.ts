interface Window {
  settings: {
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
    locale: 'fa-IR' | 'zh-CN' | 'en-US'
    rtl: boolean
    picker(h: typeof import('react').createElement): import('react').ReactElement
  }
}
