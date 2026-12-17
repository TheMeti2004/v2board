import { HttpError } from '../../../shared/http'
import { languages, locale } from '../../i18n'

// Missing states and prompts, in the same order as the language selector.
const labels = {
  open: ['Close your open ticket before creating another.', 'برای ثبت تیکت جدید، ابتدا تیکت بازتان را ببندید.', '新規作成する前に未解決のお問い合わせを終了してください。', '새 티켓을 만들기 전에 열린 티켓을 닫으세요.', 'Hãy đóng yêu cầu đang mở trước khi tạo yêu cầu mới.', '请先关闭未处理的工单，再提交新工单。', '請先關閉未處理的工單，再提交新工單。'],
  paid: ['Purchase a plan before creating a ticket.', 'برای ثبت تیکت ابتدا اشتراک بخرید.', 'お問い合わせにはプランの購入が必要です。', '먼저 요금제를 구매하세요.', 'Vui lòng mua gói trước khi tạo yêu cầu.', '请先购买套餐。', '請先購買方案。'],
  disabled: ['New tickets are disabled.', 'ثبت تیکت جدید غیرفعال است.', '現在、新規のお問い合わせは受け付けていません。', '새 티켓을 만들 수 없습니다.', 'Hiện không thể tạo yêu cầu mới.', '当前禁止提交新工单。', '目前禁止提交新工單。'],
} as const
const language = Object.keys(languages).indexOf(locale)

export function label(key: keyof typeof labels) {
  return labels[key][language] ?? labels[key][0]
}

export function policyError(error: unknown) {
  if (!(error instanceof HttpError)) return
  switch (error.serverMessage.trim()) {
    case 'There are other unresolved tickets':
    case '存在其它工单尚未处理': return label('open')
    case '请先购买套餐': return label('paid')
    case '当前套餐不允许发起工单':
    case '未知的工单状态': return label('disabled')
  }
}
