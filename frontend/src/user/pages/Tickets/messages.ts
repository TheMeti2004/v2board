import { HttpError } from '../../../shared/http'
import { locale } from '../../i18n'

// Missing states and prompts.
const labels = {
  'en-US': {
    open: 'Close your open ticket before creating another.',
    paid: 'Purchase a plan before creating a ticket.',
    disabled: 'New tickets are disabled.',
  },
  'ru-RU': {
    open: 'Закройте открытое обращение, чтобы создать новое.',
    paid: 'Купите тариф перед созданием обращения.',
    disabled: 'Создание обращений отключено.',
  },
  'fa-IR': {
    open: 'برای ثبت تیکت جدید، ابتدا تیکت بازتان را ببندید.',
    paid: 'برای ثبت تیکت ابتدا اشتراک بخرید.',
    disabled: 'ثبت تیکت جدید غیرفعال است.',
  },
  'ja-JP': {
    open: '新規作成する前に未解決のお問い合わせを終了してください。',
    paid: 'お問い合わせにはプランの購入が必要です。',
    disabled: '現在、新規のお問い合わせは受け付けていません。',
  },
  'ko-KR': {
    open: '새 티켓을 만들기 전에 열린 티켓을 닫으세요.',
    paid: '먼저 요금제를 구매하세요.',
    disabled: '새 티켓을 만들 수 없습니다.',
  },
  'vi-VN': {
    open: 'Hãy đóng yêu cầu đang mở trước khi tạo yêu cầu mới.',
    paid: 'Vui lòng mua gói trước khi tạo yêu cầu.',
    disabled: 'Hiện không thể tạo yêu cầu mới.',
  },
  'zh-CN': {
    open: '请先关闭未处理的工单，再提交新工单。',
    paid: '请先购买套餐。',
    disabled: '当前禁止提交新工单。',
  },
  'zh-TW': {
    open: '請先關閉未處理的工單，再提交新工單。',
    paid: '請先購買方案。',
    disabled: '目前禁止提交新工單。',
  },
}[locale]

export function label(key: keyof typeof labels) {
  return labels[key]
}

export function policyError(error: unknown) {
  if (!(error instanceof HttpError)) return
  if (error.code === 'ticket_paid') return label('paid')
  if (error.code === 'ticket_disabled' || error.code === 'ticket_status') return label('disabled')
  switch (error.serverMessage.trim()) {
    case 'There are other unresolved tickets':
    case '存在其它工单尚未处理': return label('open')
    case '请先购买套餐': return label('paid')
    case '当前套餐不允许发起工单':
    case '未知的工单状态': return label('disabled')
  }
}
