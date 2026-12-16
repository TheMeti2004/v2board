import { languages, locale } from '../../i18n'

// Additional states absent from the theme dictionaries, in language selector order.
const labels = {
  estimate: ['estimate', 'برآورد', '概算', '예상 금액', 'ước tính', '预估', '預估'],
  coupon: ['Invalid or unavailable coupon', 'کد تخفیف نامعتبر یا غیرقابل استفاده است.', '無効または利用できないクーポンです', '유효하지 않거나 사용할 수 없는 쿠폰입니다', 'Mã giảm giá không hợp lệ hoặc không khả dụng', '优惠券无效或不可用', '優惠券無效或不可用'],
  period: ['This coupon does not apply to this payment cycle.', 'کد تخفیف برای این دوره معتبر نیست.', 'この支払周期ではクーポンを使えません。', '이 결제 주기에는 쿠폰을 사용할 수 없습니다.', 'Mã này không áp dụng cho chu kỳ thanh toán này.', '此优惠券无法用于该付款周期。', '此優惠券無法用於該付款週期。'],
  check: ['Check orders again', 'بررسی دوبارهٔ سفارش‌ها', '注文を再確認', '주문 다시 확인', 'Kiểm tra lại đơn hàng', '重新检查订单', '重新查看訂單'],
  unknown: ['Order status unknown.', 'وضعیت سفارش مشخص نیست.', '注文状況は不明です。', '주문 상태를 확인할 수 없습니다.', 'Chưa rõ trạng thái đơn hàng.', '订单状态未知。', '訂單狀態未知。'],
} as const
const language = Object.keys(languages).indexOf(locale)

export function label(key: keyof typeof labels) {
  return labels[key][language] ?? labels[key][0]
}
