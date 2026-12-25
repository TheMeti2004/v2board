import { locale } from '../../i18n'

const summary = {
  'en-US': {
    member: 'Membership discount',
    refund: 'This estimate assumes you cancel the pending order and recover the amount held in your wallet.',
    adjustment: 'The invoice will account for any remaining subscription credit before using your wallet.',
  },
  'fa-IR': {
    member: 'تخفیف عضویت',
    refund: 'این برآورد با فرض لغو سفارش قبلی و بازگشت مبلغ کسرشده از کیف پول است.',
    adjustment: 'در فاکتور، اعتبار باقی‌ماندهٔ اشتراک پیش از کسر از کیف پول محاسبه می‌شود.',
  },
  'ru-RU': {
    member: 'Скидка участника',
    refund: 'Расчёт предполагает отмену неоплаченного заказа и возврат средств на баланс.',
    adjustment: 'В счёте остаток по подписке будет учтён до списания средств с баланса.',
  },
  'zh-CN': {
    member: '会员折扣',
    refund: '此估算假设您取消待支付订单，已扣余额将退回钱包。',
    adjustment: '账单会先抵扣剩余订阅价值，再使用钱包余额。',
  },
}
export const pricing = summary[locale as keyof typeof summary] ?? summary['en-US']

// Additional states absent from the theme dictionaries.
const labels = {
  'en-US': {
    coupon: 'Invalid or unavailable coupon',
    check: 'Check orders again',
    unknown: 'Order status unknown.',
  },
  'ru-RU': {
    coupon: 'Купон недействителен или недоступен',
    check: 'Проверить заказы снова',
    unknown: 'Статус заказа неизвестен.',
  },
  'fa-IR': {
    coupon: 'کد تخفیف نامعتبر یا غیرقابل استفاده است.',
    check: 'بررسی دوبارهٔ سفارش‌ها',
    unknown: 'وضعیت سفارش مشخص نیست.',
  },
  'ja-JP': {
    coupon: '無効または利用できないクーポンです',
    check: '注文を再確認',
    unknown: '注文状況は不明です。',
  },
  'ko-KR': {
    coupon: '유효하지 않거나 사용할 수 없는 쿠폰입니다',
    check: '주문 다시 확인',
    unknown: '주문 상태를 확인할 수 없습니다.',
  },
  'vi-VN': {
    coupon: 'Mã giảm giá không hợp lệ hoặc không khả dụng',
    check: 'Kiểm tra lại đơn hàng',
    unknown: 'Chưa rõ trạng thái đơn hàng.',
  },
  'zh-CN': {
    coupon: '优惠券无效或不可用',
    check: '重新检查订单',
    unknown: '订单状态未知。',
  },
  'zh-TW': {
    coupon: '優惠券無效或不可用',
    check: '重新查看訂單',
    unknown: '訂單狀態未知。',
  },
}[locale]

export function label(key: keyof typeof labels) {
  return labels[key]
}
