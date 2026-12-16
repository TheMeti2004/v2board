import { createElement, type ReactNode } from 'react'
import { noticeBody } from '../Dashboard/content'
import { webUrl } from '../Dashboard/model'

// Render the formatting offered by the article editor as React nodes. Existing HTML
// goes through the notice allowlist, including links, images and server placeholders.
function inline(line: string) {
  if (line.includes('<')) return noticeBody(line)
  const tokens = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|~~[^~]+~~|!?\[[^\[\]]*\]\([^\s)]+\)|https?:\/\/[^\s<>"']+)/g
  return line.split(tokens).map((token, key) => {
    if (key % 2 === 0) return token
    if (token.startsWith('`')) return <code key={key}>{token.slice(1, -1)}</code>
    if (token.startsWith('**')) return <strong key={key}>{token.slice(2, -2)}</strong>
    if (token.startsWith('*')) return <em key={key}>{token.slice(1, -1)}</em>
    if (token.startsWith('~~')) return <s key={key}>{token.slice(2, -2)}</s>
    const link = token.match(/^!?\[([^\]]*)\]\((.+)\)$/)
    const label = link?.[1] ?? token
    const url = webUrl(link?.[2] ?? token)
    if (!url) return label
    if (token.startsWith('!')) return <img key={key} src={url} alt={label} referrerPolicy="no-referrer" className="img-fluid" />
    return <a key={key} href={url} target="_blank" rel="noopener noreferrer">{label}</a>
  })
}

function blocks(text: string) {
  const lines = text.split('\n')
  const result: ReactNode[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    if (!line.trim()) continue
    const heading = line.match(/^(#{1,6}) (.*)$/)
    const item = line.match(/^([-*]|\d+\.) /)
    if (heading) {
      result.push(createElement('h' + heading[1]!.length, { key: i }, inline(heading[2]!)))
    } else if (item) {
      const start = i
      const list = item[1]!.endsWith('.') ? 'ol' : 'ul'
      const marker = list === 'ul' ? /^[-*] / : /^\d+\. /
      const items = []
      do {
        items.push(<li key={i}>{inline(lines[i]!.replace(marker, ''))}</li>)
        if (!marker.test(lines[i + 1] ?? '')) break
        i++
      } while (i < lines.length)
      result.push(createElement(list, { key: start }, items))
    } else if (line.startsWith('> ')) {
      result.push(<blockquote key={i}>{inline(line.slice(2))}</blockquote>)
    } else if (line.trimStart().startsWith('<')) {
      const start = i
      const tag = line.match(/^\s*<(article|div|ul|ol|table|blockquote|pre|script|style|iframe|object|template|noscript)\b/i)?.[1]
      if (tag) {
        const end = '</' + tag.toLowerCase() + '>'
        while (i + 1 < lines.length && !lines[i]!.toLowerCase().includes(end)) i++
      }
      const html = lines.slice(start, i + 1).join('\n')
      const content = noticeBody(html)
      result.push(/^<div class="v2board-no-access">[^<]*<\/div>$/.test(html)
        ? <div key={start} className="v2board-no-access">{content}</div> : content)
    } else {
      result.push(<p key={i}>{inline(line)}</p>)
    }
  }
  return result
}

export function articleBody(source: string) {
  return source.replace(/\r\n?/g, '\n').split(/^```[^\n]*$/m).map((part, i) => i % 2
    ? <pre key={i}><code>{part.replace(/^\n/, '')}</code></pre>
    : blocks(part))
}
