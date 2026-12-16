import { HttpError } from '../../../shared/http'
import { languages, locale, t } from '../../i18n'

// Missing states and prompts, in the same order as the language selector.
const labels = {
  pending: ['Pending', 'در انتظار بررسی', '対応待ち', '처리 대기 중', 'Chờ xử lý', '待处理', '待處理'],
  answered: ['Answered', 'پاسخ داده شده', '回答済み', '답변 완료', 'Đã trả lời', '已答复', '已答覆'],
  confirmClose: ['Close this ticket?', 'این تیکت بسته شود؟', 'このお問い合わせを終了しますか？', '이 티켓을 닫을까요?', 'Đóng yêu cầu này?', '确定关闭此工单吗？', '確定關閉此工單嗎？'],
  open: ['Close your open ticket before creating another.', 'برای ثبت تیکت جدید، ابتدا تیکت بازتان را ببندید.', '新規作成する前に未解決のお問い合わせを終了してください。', '새 티켓을 만들기 전에 열린 티켓을 닫으세요.', 'Hãy đóng yêu cầu đang mở trước khi tạo yêu cầu mới.', '请先关闭未处理的工单，再提交新工单。', '請先關閉未處理的工單，再提交新工單。'],
  paid: ['Purchase a plan before creating a ticket.', 'برای ثبت تیکت ابتدا اشتراک بخرید.', 'お問い合わせにはプランの購入が必要です。', '먼저 요금제를 구매하세요.', 'Vui lòng mua gói trước khi tạo yêu cầu.', '请先购买套餐。', '請先購買方案。'],
  disabled: ['New tickets are disabled.', 'ثبت تیکت جدید غیرفعال است.', '現在、新規のお問い合わせは受け付けていません。', '새 티켓을 만들 수 없습니다.', 'Hiện không thể tạo yêu cầu mới.', '当前禁止提交新工单。', '目前禁止提交新工單。'],
} as const
const language = Object.keys(languages).indexOf(locale)

export function label(key: keyof typeof labels) {
  return labels[key][language] ?? labels[key][0]
}

// Some legacy translations describe orders, or call both dialog actions “Cancel”.
const corrections: Partial<Record<typeof locale, Record<string, string>>> = {
  'en-US': { '新的工单': 'New Ticket', '关闭': 'Close' },
  'fa-IR': {
    '工单历史': 'تاریخچهٔ تیکت‌ها', '新的工单': 'تیکت جدید', '工单级别': 'اولویت تیکت', '工单等级': 'اولویت تیکت',
    '工单状态': 'وضعیت تیکت', '已关闭': 'بسته شده', '查看': 'مشاهده', '消息': 'پیام',
    '请输入工单主题': 'موضوع تیکت را وارد کنید', '请选择工单等级': 'اولویت تیکت را انتخاب کنید',
    '请描述你遇到的问题': 'مشکل خود را شرح دهید',
  },
  'ko-KR': { '最后回复': '마지막 답변', '已关闭': '닫힘' },
  'vi-VN': { '工单历史': 'Lịch sử yêu cầu', '新的工单': 'Yêu cầu mới' },
}

export function ticketText(key: string) {
  return corrections[locale]?.[key] ?? t(key)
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
