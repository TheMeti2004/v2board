import { locale } from '../../i18n'
import { noticeBody } from '../Dashboard/content'
import './plans.css'

// The original dictionaries lack the availability and feature states.
export const labels = {
  'en-US': { unavailable: 'Unavailable', yes: 'Included', no: 'Not included' },
  'ru-RU': { unavailable: 'Недоступно', yes: 'Включено', no: 'Не включено' },
  'fa-IR': { unavailable: 'ناموجود', yes: 'دارد', no: 'ندارد' },
  'ja-JP': { unavailable: '購入不可', yes: 'あり', no: 'なし' },
  'ko-KR': { unavailable: '구매 불가', yes: '포함', no: '미포함' },
  'vi-VN': { unavailable: 'Không khả dụng', yes: 'Bao gồm', no: 'Không bao gồm' },
  'zh-CN': { unavailable: '暂不可用', yes: '支持', no: '不支持' },
  'zh-TW': { unavailable: '暫不可用', yes: '支援', no: '不支援' },
}[locale]

function readFeatures(content: string) {
  if (!content.trimStart().startsWith('[')) return
  try {
    const items: unknown = JSON.parse(content)
    if (!Array.isArray(items) || !items.every(item => typeof item?.feature === 'string')) return
    return items.map(({ feature, support }) => ({
      text: feature as string, included: support === true || support === 1 || support === '1',
    }))
  } catch {
    // A description beginning with "[" can also be ordinary text.
    return
  }
}

export function planContent(content: string, detail = false) {
  if (!content) return null
  const features = readFeatures(content)
  const spacing = detail ? 'v2board-plan-content' + (features ? ' px-3' : '') : 'mb-3'
  return <div className={'plan-description ' + spacing}>
    {features ? features.map(({ text, included }, index) =>
      <div key={index} className={'mb-2' + (included ? '' : ' opacity-25')}>
        <i className={'si text-primary font-size-lg ' + (included ? 'si-check' : 'si-close')} aria-hidden="true" />
        <span className="sr-only">{included ? labels.yes : labels.no} </span>
        <span className="px-2">{text}</span>
      </div>
    ) : noticeBody(content)}
  </div>
}
