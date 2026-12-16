import { languages, locale, t } from '../../i18n'
import { periodLabels, type BillingPeriod } from '../Plans/model'

const statuses = ['待支付', '开通中', '已取消', '已完成', '已折抵']
const persianStatuses = ['در انتظار پرداخت', 'در حال پردازش', 'لغو شده', 'تکمیل شده', 'تهاتر شده']

export function orderStatus(status: number) {
  const key = statuses[status]
  return locale === 'fa-IR' ? persianStatuses[status] ?? '—' : key ? t(key) : '—'
}

export function orderPeriod(period: string) {
  if (period === 'deposit') return t('充值')
  if (period === 'reset_price') return locale === 'fa-IR' ? 'بستهٔ بازنشانی حجم' : t('流量重置包')
  return Object.hasOwn(periodLabels, period) ? t(periodLabels[period as BillingPeriod]) : '—'
}

export function cancelLabel() {
  return locale === 'fa-IR' ? 'لغو سفارش' : t('关闭订单')
}

export function cancelWarning() {
  return locale === 'fa-IR'
    ? 'اگر قبلاً پرداخت کرده‌اید، لغو سفارش ممکن است مانع ثبت پرداخت شود. سفارش لغو شود؟'
    : t('如果你已经付款，取消订单可能会导致支付失败，确定取消订单吗？')
}

// Extra checkout states absent from the theme, in the language selector's order.
const labels = {
  closeQr: ['Close QR code', 'بستن کد QR', 'QRコードを閉じる', 'QR 코드 닫기', 'Đóng mã QR', '关闭二维码', '關閉二維碼'],
  bonus: ['Top-up bonus', 'پاداش شارژ', 'チャージ特典', '충전 보너스', 'Thưởng nạp tiền', '充值奖励', '儲值獎勵'],
  credit: ['Wallet credit', 'مبلغ واریزی به کیف پول', 'チャージ合計額', '지갑 적립액', 'Số tiền vào ví', '实际到账', '實際到帳'],
  check: ['Check order status', 'بررسی وضعیت سفارش', '注文状況を確認', '주문 상태 확인', 'Kiểm tra đơn hàng', '查询订单状态', '查詢訂單狀態'],
  unknown: ['Payment status unknown. Check the order before paying again.', 'نتیجهٔ پرداخت مشخص نیست. پیش از پرداخت مجدد وضعیت سفارش را بررسی کنید.', '決済状況は不明です。再度支払う前に注文をご確認ください。', '결제 결과를 알 수 없습니다. 다시 결제하기 전에 주문을 확인하세요.', 'Chưa rõ kết quả thanh toán. Hãy kiểm tra đơn hàng trước khi thanh toán lại.', '支付状态未知，请在再次付款前查询订单。', '付款狀態不明，再次付款前請先查詢訂單。'],
  methods: ['No payment methods available', 'هیچ روش پرداختی در دسترس نیست.', '利用可能な支払い方法がありません', '사용 가능한 결제 수단이 없습니다', 'Không có phương thức thanh toán', '暂无可用支付方式', '暫無可用的付款方式'],
  qr: ['Show QR code', 'نمایش کد QR', 'QRコードを表示', 'QR 코드 보기', 'Hiển thị mã QR', '显示二维码', '顯示 QR 碼'],
  failed: ['Payment failed', 'پرداخت ناموفق بود.', '支払いに失敗しました', '결제 실패', 'Thanh toán thất bại', '支付失败', '付款失敗'],
  privacy: ['Stripe processes your card details. We do not save them.', 'اطلاعات کارت را Stripe پردازش می‌کند. ما آن‌ها را ذخیره نمی‌کنیم.', 'カード情報は Stripe が処理し、当サイトでは保存しません。', '카드 정보는 Stripe에서 처리하며 당사는 저장하지 않습니다.', 'Stripe xử lý thông tin thẻ. Chúng tôi không lưu thông tin này.', '银行卡信息由 Stripe 处理，我们不会保存。', '信用卡資訊由 Stripe 處理，我們不會儲存。'],
} as const
const language = Object.keys(languages).indexOf(locale)

export function label(key: keyof typeof labels) {
  return labels[key][language] ?? labels[key][0]
}
