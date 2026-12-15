import { languages, locale, t } from '../../i18n'

// Missing from the default theme dictionaries, in the same order as languages.
const labels = {
  discard: ['Discard unsaved changes?', 'تغییرات ذخیره‌نشده کنار گذاشته شود؟', '未保存の変更を破棄しますか？', '저장하지 않은 변경사항을 삭제할까요?', 'Bỏ thay đổi chưa lưu?', '放弃未保存的更改？', '放棄未儲存的變更？'],
  amount: ['Top-up amount', 'مبلغ شارژ', 'チャージ金額', '충전 금액', 'Số tiền nạp', '请输入充值金额', '請輸入儲值金額'],
  range: ['Enter 0.01 to 99,999.98, up to two decimal places.', 'مبلغی بین ۰٫۰۱ و ۹۹٬۹۹۹٫۹۸ با حداکثر دو رقم اعشار وارد کنید.', '0.01〜99,999.98を小数点以下2桁以内で入力してください。', '0.01~99,999.98 사이의 금액을 소수 둘째 자리까지 입력하세요.', 'Nhập từ 0,01 đến 99.999,98 với tối đa hai chữ số thập phân.', '请输入 0.01 至 99,999.98，最多两位小数。', '請輸入 0.01 至 99,999.98，最多兩位小數。'],
  on: ['Enable', 'فعال‌سازی', '有効にする', '사용', 'Bật', '开启', '開啟'],
  off: ['Disable', 'غیرفعال‌سازی', '無効にする', '사용 안 함', 'Tắt', '关闭', '關閉'],
  saved: ['Saved', 'ذخیره شد', '保存しました', '저장했습니다', 'Đã lưu', '保存成功', '儲存成功'],
  signIn: ['Sign in again after changing your password.', 'بعد از تغییر رمز عبور دوباره وارد شوید.', '変更後、再度ログインしてください。', '비밀번호 변경 후 다시 로그인하세요.', 'Đăng nhập lại sau khi đổi mật khẩu.', '修改密码后请重新登录。', '修改密碼後請重新登入。'],
  incorrect: ['Incorrect old password', 'رمز عبور فعلی اشتباه است', '現在のパスワードが違います', '기존 비밀번호가 틀렸습니다', 'Mật khẩu cũ không đúng', '旧密码有误', '舊密碼有誤'],
  invalid: ['Invalid or unavailable gift card', 'کارت هدیه نامعتبر یا غیرقابل استفاده است', '無効または使用できないギフトカードです', '유효하지 않거나 사용할 수 없는 기프트 카드입니다', 'Thẻ quà tặng không hợp lệ hoặc không khả dụng', '礼品卡无效或不可用', '禮品卡無效或無法使用'],
  used: ['Gift card already used', 'این کارت هدیه قبلاً استفاده شده است', '使用済みのギフトカードです', '이미 사용한 기프트 카드입니다', 'Thẻ quà tặng đã được sử dụng', '礼品卡已使用', '禮品卡已使用'],
  redeemed: ['Gift card redeemed', 'کارت هدیه اعمال شد', 'ギフトカードを利用しました', '기프트 카드를 사용했습니다', 'Đổi thẻ thành công', '兑换成功', '兌換成功'],
  days: ['days', 'روز', '日', '일', 'ngày', '天', '天'],
  unbind: ['Unlink Telegram', 'قطع اتصال تلگرام', 'Telegramの連携解除', '텔레그램 연결 해제', 'Hủy liên kết Telegram', '解除绑定', '解除綁定'],
  rebind: ['You will need to link Telegram again to use it.', 'برای استفادهٔ دوباره باید تلگرام را مجدداً متصل کنید.', '再度利用するにはTelegramと連携し直してください。', '다시 사용하려면 텔레그램을 다시 연결해야 합니다.', 'Bạn cần liên kết lại Telegram để sử dụng.', '如果你的Telegram ID已失效可以进行此操作。重置后你需要重新进行绑定。', '如要再次使用，請重新綁定 Telegram。'],
} as const
const language = Object.keys(languages).indexOf(locale)

export function label(key: keyof typeof labels) {
  return labels[key][language] ?? labels[key][0]
}

export function redeemedGift(type: number, value: number, currency: string) {
  const message = label('redeemed')
  if (!Number.isFinite(value)) return message
  switch (type) {
    case 1: return `${message} · ${(value / 100).toFixed(2)} ${currency}`
    case 2: return `${message} · ${t('订阅')} ${value} ${label('days')}`
    case 3: return `${message} · ${value} GB`
    case 4: return `${message} · ${t('重置当月流量')}`
    case 5: return `${message} · ${value === 0 ? t('该订阅长期有效') : t('订阅') + ' ' + value + ' ' + label('days')}`
    default: return message
  }
}
