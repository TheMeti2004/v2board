import { locale, t } from '../../i18n'

// Missing from the default theme dictionaries.
const labels = {
  'en-US': {
    discard: 'Discard unsaved changes?',
    amount: 'Top-up amount',
    range: 'Enter 0.01 to 99,999.98, up to two decimal places.',
    on: 'Enable',
    off: 'Disable',
    saved: 'Saved',
    signIn: 'Sign in again after changing your password.',
    incorrect: 'Incorrect old password',
    invalid: 'Invalid or unavailable gift card',
    used: 'Gift card already used',
    redeemed: 'Gift card redeemed',
    days: 'days',
    unbind: 'Unlink Telegram',
    rebind: 'You will need to link Telegram again to use it.',
  },
  'ru-RU': {
    discard: 'Отменить несохранённые изменения?',
    amount: 'Сумма пополнения',
    range: 'Введите от 0,01 до 99 999,98 с точностью до двух знаков после запятой.',
    on: 'Включить',
    off: 'Отключить',
    saved: 'Сохранено',
    signIn: 'После смены пароля войдите снова.',
    incorrect: 'Неверный старый пароль',
    invalid: 'Подарочная карта недействительна или недоступна',
    used: 'Карта уже использована',
    redeemed: 'Карта активирована',
    days: 'дн.',
    unbind: 'Отвязать Telegram',
    rebind: 'Чтобы использовать Telegram, потребуется привязать его снова.',
  },
  'fa-IR': {
    discard: 'تغییرات ذخیره‌نشده کنار گذاشته شود؟',
    amount: 'مبلغ شارژ',
    range: 'مبلغی بین ۰٫۰۱ و ۹۹٬۹۹۹٫۹۸ با حداکثر دو رقم اعشار وارد کنید.',
    on: 'فعال‌سازی',
    off: 'غیرفعال‌سازی',
    saved: 'ذخیره شد',
    signIn: 'بعد از تغییر رمز عبور دوباره وارد شوید.',
    incorrect: 'رمز عبور فعلی اشتباه است',
    invalid: 'کارت هدیه نامعتبر یا غیرقابل استفاده است',
    used: 'این کارت هدیه قبلاً استفاده شده است',
    redeemed: 'کارت هدیه اعمال شد',
    days: 'روز',
    unbind: 'قطع اتصال تلگرام',
    rebind: 'برای استفادهٔ دوباره باید تلگرام را مجدداً متصل کنید.',
  },
  'ja-JP': {
    discard: '未保存の変更を破棄しますか？',
    amount: 'チャージ金額',
    range: '0.01〜99,999.98を小数点以下2桁以内で入力してください。',
    on: '有効にする',
    off: '無効にする',
    saved: '保存しました',
    signIn: '変更後、再度ログインしてください。',
    incorrect: '現在のパスワードが違います',
    invalid: '無効または使用できないギフトカードです',
    used: '使用済みのギフトカードです',
    redeemed: 'ギフトカードを利用しました',
    days: '日',
    unbind: 'Telegramの連携解除',
    rebind: '再度利用するにはTelegramと連携し直してください。',
  },
  'ko-KR': {
    discard: '저장하지 않은 변경사항을 삭제할까요?',
    amount: '충전 금액',
    range: '0.01~99,999.98 사이의 금액을 소수 둘째 자리까지 입력하세요.',
    on: '사용',
    off: '사용 안 함',
    saved: '저장했습니다',
    signIn: '비밀번호 변경 후 다시 로그인하세요.',
    incorrect: '기존 비밀번호가 틀렸습니다',
    invalid: '유효하지 않거나 사용할 수 없는 기프트 카드입니다',
    used: '이미 사용한 기프트 카드입니다',
    redeemed: '기프트 카드를 사용했습니다',
    days: '일',
    unbind: '텔레그램 연결 해제',
    rebind: '다시 사용하려면 텔레그램을 다시 연결해야 합니다.',
  },
  'vi-VN': {
    discard: 'Bỏ thay đổi chưa lưu?',
    amount: 'Số tiền nạp',
    range: 'Nhập từ 0,01 đến 99.999,98 với tối đa hai chữ số thập phân.',
    on: 'Bật',
    off: 'Tắt',
    saved: 'Đã lưu',
    signIn: 'Đăng nhập lại sau khi đổi mật khẩu.',
    incorrect: 'Mật khẩu cũ không đúng',
    invalid: 'Thẻ quà tặng không hợp lệ hoặc không khả dụng',
    used: 'Thẻ quà tặng đã được sử dụng',
    redeemed: 'Đổi thẻ thành công',
    days: 'ngày',
    unbind: 'Hủy liên kết Telegram',
    rebind: 'Bạn cần liên kết lại Telegram để sử dụng.',
  },
  'zh-CN': {
    discard: '放弃未保存的更改？',
    amount: '请输入充值金额',
    range: '请输入 0.01 至 99,999.98，最多两位小数。',
    on: '开启',
    off: '关闭',
    saved: '保存成功',
    signIn: '修改密码后请重新登录。',
    incorrect: '旧密码有误',
    invalid: '礼品卡无效或不可用',
    used: '礼品卡已使用',
    redeemed: '兑换成功',
    days: '天',
    unbind: '解除绑定',
    rebind: '如果你的Telegram ID已失效可以进行此操作。重置后你需要重新进行绑定。',
  },
  'zh-TW': {
    discard: '放棄未儲存的變更？',
    amount: '請輸入儲值金額',
    range: '請輸入 0.01 至 99,999.98，最多兩位小數。',
    on: '開啟',
    off: '關閉',
    saved: '儲存成功',
    signIn: '修改密碼後請重新登入。',
    incorrect: '舊密碼有誤',
    invalid: '禮品卡無效或無法使用',
    used: '禮品卡已使用',
    redeemed: '兌換成功',
    days: '天',
    unbind: '解除綁定',
    rebind: '如要再次使用，請重新綁定 Telegram。',
  },
}[locale]

export function label(key: keyof typeof labels) {
  return labels[key]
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
