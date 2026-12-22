import { disable, enable } from 'darkreader'

// The original admin and customer panels share this preference.
export function isDark() {
  return /(?:^|;\s*)dark_mode=1(?:;|$)/.test(document.cookie)
}

export function darkMode(dark: boolean) {
  if (dark) enable({ brightness: 100, contrast: 90, sepia: 10 }, {
    // Keep the theme artwork unchanged. Analyzing it would trigger
    // DarkReader's blob image probe under the panel CSP.
    ignoreImageAnalysis: ['.theme-settings [data-theme="default"]'],
    // This sheet only positions and sizes content. Its container rules need
    // no color conversion and trigger deprecated CSSOM reads in Firefox.
    ignoreCSSUrl: ['/assets/admin/dashboard-stats.css'],
  })
  else disable()
}

export function saveDarkMode(dark: boolean) {
  darkMode(dark)
  document.cookie = 'dark_mode=' + Number(dark) + '; Path=/; Max-Age=31536000; SameSite=Lax'
}
