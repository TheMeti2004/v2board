import { locale, t } from '../../i18n'
import { periodLabels, type BillingPeriod } from '../Plans/model'

const statuses = ['待支付', '开通中', '已取消', '已完成', '已折抵']

export function orderStatus(status: number) {
  const key = statuses[status]
  return key ? t(key) : '—'
}

export function orderPeriod(period: string) {
  if (period === 'deposit') return t('充值')
  if (period === 'reset_price') return locale === 'fa-IR' ? 'بستهٔ بازنشانی حجم' : t('流量重置包')
  return Object.hasOwn(periodLabels, period) ? t(periodLabels[period as BillingPeriod]) : '—'
}

export function cancelLabel() {
  return t('关闭订单')
}

export function cancelWarning() {
  return t('如果你已经付款，取消订单可能会导致支付失败，确定取消订单吗？')
}

// Extra checkout states absent from the theme.
const labels = {
  'en-US': {
    closeQr: 'Close QR code',
    bonus: 'Top-up bonus',
    credit: 'Wallet credit',
    check: 'Check order status',
    unknown: 'Payment status unknown. Check the order before paying again.',
    methods: 'No payment methods available',
    qr: 'Show QR code',
    failed: 'Payment failed',
    privacy: 'Stripe processes your card details. We do not save them.',
  },
  'ru-RU': {
    closeQr: 'Закрыть QR-код',
    bonus: 'Бонус за пополнение',
    credit: 'Зачисление в кошелёк',
    check: 'Проверить статус заказа',
    unknown: 'Статус платежа неизвестен. Перед повторной оплатой проверьте заказ.',
    methods: 'Нет доступных способов оплаты',
    qr: 'Показать QR-код',
    failed: 'Ошибка оплаты',
    privacy: 'Stripe обрабатывает данные карты. Мы их не сохраняем.',
  },
  'fa-IR': {
    closeQr: 'بستن کد QR',
    bonus: 'پاداش شارژ',
    credit: 'مبلغ واریزی به کیف پول',
    check: 'بررسی وضعیت سفارش',
    unknown: 'نتیجهٔ پرداخت مشخص نیست. پیش از پرداخت مجدد وضعیت سفارش را بررسی کنید.',
    methods: 'هیچ روش پرداختی در دسترس نیست.',
    qr: 'نمایش کد QR',
    failed: 'پرداخت ناموفق بود.',
    privacy: 'اطلاعات کارت را Stripe پردازش می‌کند. ما آن‌ها را ذخیره نمی‌کنیم.',
  },
  'ja-JP': {
    closeQr: 'QRコードを閉じる',
    bonus: 'チャージ特典',
    credit: 'チャージ合計額',
    check: '注文状況を確認',
    unknown: '決済状況は不明です。再度支払う前に注文をご確認ください。',
    methods: '利用可能な支払い方法がありません',
    qr: 'QRコードを表示',
    failed: '支払いに失敗しました',
    privacy: 'カード情報は Stripe が処理し、当サイトでは保存しません。',
  },
  'ko-KR': {
    closeQr: 'QR 코드 닫기',
    bonus: '충전 보너스',
    credit: '지갑 적립액',
    check: '주문 상태 확인',
    unknown: '결제 결과를 알 수 없습니다. 다시 결제하기 전에 주문을 확인하세요.',
    methods: '사용 가능한 결제 수단이 없습니다',
    qr: 'QR 코드 보기',
    failed: '결제 실패',
    privacy: '카드 정보는 Stripe에서 처리하며 당사는 저장하지 않습니다.',
  },
  'vi-VN': {
    closeQr: 'Đóng mã QR',
    bonus: 'Thưởng nạp tiền',
    credit: 'Số tiền vào ví',
    check: 'Kiểm tra đơn hàng',
    unknown: 'Chưa rõ kết quả thanh toán. Hãy kiểm tra đơn hàng trước khi thanh toán lại.',
    methods: 'Không có phương thức thanh toán',
    qr: 'Hiển thị mã QR',
    failed: 'Thanh toán thất bại',
    privacy: 'Stripe xử lý thông tin thẻ. Chúng tôi không lưu thông tin này.',
  },
  'zh-CN': {
    closeQr: '关闭二维码',
    bonus: '充值奖励',
    credit: '实际到账',
    check: '查询订单状态',
    unknown: '支付状态未知，请在再次付款前查询订单。',
    methods: '暂无可用支付方式',
    qr: '显示二维码',
    failed: '支付失败',
    privacy: '银行卡信息由 Stripe 处理，我们不会保存。',
  },
  'zh-TW': {
    closeQr: '關閉二維碼',
    bonus: '儲值獎勵',
    credit: '實際到帳',
    check: '查詢訂單狀態',
    unknown: '付款狀態不明，再次付款前請先查詢訂單。',
    methods: '暫無可用的付款方式',
    qr: '顯示 QR 碼',
    failed: '付款失敗',
    privacy: '信用卡資訊由 Stripe 處理，我們不會儲存。',
  },
}[locale]

export function label(key: keyof typeof labels) {
  return labels[key]
}
