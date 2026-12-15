import { useEffect, useMemo } from 'react'
import { locale, rtl, t } from '../../i18n'

const elements = new Set((
  'main article section header footer nav aside div span h1 h2 h3 h4 h5 h6 p br hr ' +
  'a b i em strong u small mark sub sup s code pre blockquote cite time ul ol li dl dt dd ' +
  'table caption thead tbody tfoot tr th td figure figcaption img details summary style'
).split(' '))
const attributes = new Set('id class style title lang dir alt width height colspan rowspan open'.split(' '))
const policy = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"

function homepageDocument(value?: string) {
  if (!value) return null
  // Template contents are inert, so parsing cannot start a request before filtering.
  const template = document.createElement('template')
  try {
    const encoded = atob(value)
    if (/[^\x20-\x7e]/.test(encoded)) return null
    template.innerHTML = decodeURI(encoded)
  } catch {
    return null
  }

  for (const element of template.content.querySelectorAll('*')) {
    if (!(element instanceof HTMLElement) || !elements.has(element.localName)) {
      element.remove()
      continue
    }
    for (const name of element.getAttributeNames()) {
      if (element.localName === 'img' && name === 'src' &&
          /^data:image\/(?:png|gif|jpeg|webp);base64,/i.test(element.getAttribute(name) ?? '')) continue
      if (!attributes.has(name)) element.removeAttribute(name)
    }
  }
  const styles = template.content.querySelectorAll('style')
  for (const style of styles) style.remove()
  if (!template.content.textContent?.trim() && !template.content.querySelector('img[src]')) return null

  return `<!doctype html><html lang="${locale}" dir="${rtl ? 'rtl' : 'ltr'}"><head>` +
    `<meta http-equiv="Content-Security-Policy" content="${policy}"><style>body{margin:0}</style>` +
    `${Array.from(styles, style => style.outerHTML).join('')}</head><body>${template.innerHTML}</body></html>`
}

export function Entry() {
  const { homepage, title } = window.settings
  const page = useMemo(() => homepageDocument(homepage), [homepage])

  useEffect(() => {
    if (page) return
    const entry = /^(?:#\/?)?(\?.*)?$/.exec(location.hash)
    if (entry) location.replace('#/login' + (entry[1] ?? ''))
  }, [page])

  return page ? <iframe className="d-block w-100 vh-100 border-0" title={title || t('总览')}
    sandbox="" referrerPolicy="no-referrer" srcDoc={page} /> : null
}
