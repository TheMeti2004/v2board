import { createElement, type ReactNode } from 'react'
import { locale } from '../../i18n'
import { webUrl } from './model'

// These messages aren't in the legacy locale files.
export const actions = {
  'en-US': {
    reset: 'Buy Data Reset Package', period: 'Start Next Data Cycle Early', question: 'Start the next data cycle early?',
    warning: 'This will reset your usage and shorten your subscription by the time left in this cycle. For calendar resets, a full 30 days or 365 days will be deducted.',
    success: 'The next data cycle has started.',
  },
  'ru-RU': {
    reset: 'Купить сброс трафика', period: 'Начать новый период досрочно', question: 'Начать следующий период досрочно?',
    warning: 'Расход трафика обнулится, а срок подписки сократится на остаток текущего периода. При сбросе по календарю спишется 30 или 365 дней целиком.',
    success: 'Начался новый период.',
  },
  'fa-IR': {
    reset: 'خرید بستهٔ بازنشانی ترافیک', period: 'شروع زودتر دورهٔ بعدی', question: 'دورهٔ بعدی ترافیک زودتر شروع شود؟',
    warning: 'مصرف ترافیک صفر می‌شود و زمان باقی‌ماندهٔ این دوره از اشتراک شما کم می‌شود. در بازنشانی تقویمی، ۳۰ روز یا ۳۶۵ روز کامل کسر می‌شود.',
    success: 'دورهٔ جدید ترافیک شروع شد.',
  },
  'ja-JP': {
    reset: 'データ使用量リセットパックを購入', period: '次の通信期間を前倒しで開始', question: '次の通信期間を前倒しで開始しますか？',
    warning: '使用量がリセットされ、今期の残り日数が契約期間から差し引かれます。暦に基づくリセットでは30日または365日が差し引かれます。',
    success: '次の通信期間が始まりました。',
  },
  'ko-KR': {
    reset: '데이터 초기화 패키지 구매', period: '다음 데이터 주기 조기 시작', question: '다음 데이터 주기를 미리 시작할까요?',
    warning: '데이터 사용량이 초기화되고 현재 주기의 남은 기간이 구독 기간에서 차감됩니다. 달력 기준 초기화 시 30일 또는 365일이 차감됩니다.',
    success: '다음 데이터 주기가 시작되었습니다.',
  },
  'vi-VN': {
    reset: 'Mua gói đặt lại dung lượng', period: 'Bắt đầu chu kỳ mới sớm', question: 'Bắt đầu sớm chu kỳ dữ liệu tiếp theo?',
    warning: 'Dung lượng đã dùng sẽ về 0 và thời hạn đăng ký sẽ bị trừ số ngày còn lại của chu kỳ này. Nếu đặt lại theo lịch, hệ thống sẽ trừ đủ 30 hoặc 365 ngày.',
    success: 'Chu kỳ dữ liệu mới đã bắt đầu.',
  },
  'zh-CN': {
    reset: '购买流量重置包', period: '提前开启流量周期', question: '确定开启下一个流量周期？',
    warning: '系统将重置已用流量，并从订阅时长中扣除当前周期剩余的天数。按自然月或自然年重置时，将扣除整月30天或整年365天。',
    success: '提前开启流量周期成功',
  },
  'zh-TW': {
    reset: '購買流量重置包', period: '提前開啟流量週期', question: '確定開啟下一個流量週期？',
    warning: '系統將重置已用流量，並從訂閱時長中扣除目前週期剩餘的天數。按自然月或自然年重置時，將扣除整月30天或整年365天。',
    success: '已提前開啟流量週期',
  },
}[locale]

const formatting = new Set([
  'article', 'div', 'p', 'span', 'strong', 'b', 'em', 'i', 'u', 's', 'ol', 'ul', 'li', 'blockquote',
  'code', 'pre', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
])

// Rebuild only supported formatting. Never insert the response or its attributes into the live DOM.
export function noticeBody(content: string): ReactNode {
  const { body } = new DOMParser().parseFromString(content, 'text/html')
  function render(node: Node, depth: number): ReactNode {
    if (depth > 32) return node.textContent
    return Array.from(node.childNodes, (child, key) => {
      if (child.nodeType === Node.TEXT_NODE) return child.textContent
      if (!(child instanceof HTMLElement)) return null
      const tag = child.localName
      if (['script', 'style', 'iframe', 'object', 'template', 'noscript'].includes(tag)) return null
      if (tag === 'br' || tag === 'hr') return createElement(tag, { key })
      if (tag === 'img') {
        const src = webUrl(child.getAttribute('src'))
        const alt = child.getAttribute('alt') ?? ''
        return src ? createElement('img', { key, src, alt, referrerPolicy: 'no-referrer', className: 'img-fluid' }) : alt
      }
      const children = render(child, depth + 1)
      if (tag === 'a') {
        const href = webUrl(child.getAttribute('href'))
        if (href) return createElement('a', { key, href, target: '_blank', rel: 'noopener noreferrer' }, children)
      }
      return formatting.has(tag) ? createElement(tag, { key }, children) : children
    })
  }
  return render(body, 0)
}

export function clients(url: string) {
  const title = encodeURIComponent(window.settings.title)
  const encoded = encodeURIComponent(url)
  const apps = [
    { name: 'Hiddify', href: 'hiddify://import/' + url + '&flag=sing#' + title },
    { name: 'Sing-box', href: 'sing-box://import-remote-profile?url=' + encoded + '#' + title },
  ]
  const platform = navigator.userAgent
  const surge = 'surge:///install-config?url=' + encoded + '&name=' + title
  const meta = 'clash://install-config?url=' + encodeURIComponent(url + '&flag=meta') + '&name=' + title
  if (/iphone|ipad/i.test(platform) || (/Mac/.test(platform) && navigator.maxTouchPoints > 2)) {
    const sub = btoa(url + '&flag=shadowrocket').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    const remote = JSON.stringify({ server_remote: [url + ', tag=' + window.settings.title] })
    apps.push(
      { name: 'Shadowrocket', href: 'shadowrocket://add/sub://' + sub + '?remark=' + title },
      { name: 'QuantumultX', href: 'quantumult-x:///update-configuration?remote-resource=' + encodeURI(remote) },
      { name: 'Surge', href: surge },
      { name: 'Stash', href: 'stash://install-config?url=' + encoded + '&name=' + title },
    )
  }
  if (/macintosh/i.test(platform)) apps.push({ name: 'ClashX', href: 'clash://install-config?url=' + encoded + '&name=' + title })
  if (/windows/i.test(platform)) apps.push({ name: 'ClashMeta', href: meta })
  if (/android/i.test(platform)) apps.push(
    { name: 'NekoBox For Android', href: meta },
    { name: 'ClashMeta For Android', href: meta },
    { name: 'Surfboard', href: surge },
  )
  return apps
}
