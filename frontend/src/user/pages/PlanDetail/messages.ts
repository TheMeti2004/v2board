import { locale } from '../../i18n'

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
