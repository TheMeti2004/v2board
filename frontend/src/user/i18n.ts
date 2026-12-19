export const languages = {
  'en-US': 'English', 'fa-IR': 'فارسی', 'ja-JP': '日本語', 'ko-KR': '한국어',
  'vi-VN': 'Tiếng Việt', 'zh-CN': '简体中文', 'zh-TW': '繁體中文',
}
export type Locale = keyof typeof languages | 'ru-RU'
const codes = Object.keys(languages)
const supported = (value: string | null | undefined): value is Locale => codes.some(code => code === value)

export function initialLocale(cookie: string, saved: string | null, browser: string): Locale {
  const preferred = /(?:^|;\s*)i18n=([^;]+)/.exec(cookie)?.[1]
  if (supported(preferred)) return preferred
  // The legacy bootstrap normalizes these browser languages even with umi_locale set.
  const detected: Record<string, Locale> = { en:'en-US', zh:'zh-CN', ja:'ja-JP', vi:'vi-VN', ko:'ko-KR' }
  return detected[browser.split('-')[0]!] ?? (supported(saved) ? saved : supported(browser) ? browser : 'zh-CN')
}

const selection = window.panelPreferences?.language()
export const languageOptions: Record<string, string> = selection?.names ?? languages
function legacyLocale() {
  let saved = null
  let cookie = ''
  try { saved = localStorage.getItem('umi_locale') } catch { /* storage unavailable */ }
  try { cookie = document.cookie } catch { /* cookies unavailable */ }
  return initialLocale(cookie, saved, navigator.language)
}
export const locale: Locale = selection ? (selection.locale === 'ru-RU' || supported(selection.locale) ? selection.locale : 'en-US') : legacyLocale()
export const rtl = selection ? selection.dir === 'rtl' : locale === 'fa-IR'

export function cacheLegacyLocale() {
  if (selection) return
  try { localStorage.setItem('umi_locale', locale) } catch { /* optional compatibility cache */ }
}

export function setLanguage(next: string) {
  if (!Object.hasOwn(languageOptions, next)) return
  if (next !== locale && window.panelAccount?.pick(next)) return
  if (selection) {
    if (!window.panelPreferences?.chooseLanguage(next)) return
  } else {
    try { localStorage.setItem('umi_locale', next) } catch { /* try the legacy cookie */ }
    document.cookie = 'i18n=' + next + '; Max-Age=31536000; Path=/; SameSite=Lax'
  }
  if (next !== locale) location.reload()
}

const labels: Record<string, string> = {
  'en-US': {
    wait: 'Please wait before requesting another code',
    loading: 'Loading…',
    invalidLogin: 'Incorrect email or password',
    expiredLink: 'Invalid or expired link',
    closed: 'Registration is closed',
    invalidCode: 'Invalid code',
    required: 'Complete the required fields',
    retry: 'Retry',
    language: 'Language',
    emailError: 'Invalid or already registered email',
    shortPassword: 'Use at least 8 characters',
    darkMode: 'Dark mode',
    menu: 'Menu',
    empty: 'No data',
    unknown: 'Check the result before trying again',
  },
  'ru-RU': {
    wait: 'Подождите перед повторным запросом кода',
    loading: 'Загрузка…',
    invalidLogin: 'Неверный адрес электронной почты или пароль.',
    expiredLink: 'Ссылка недействительна или устарела',
    closed: 'Регистрация закрыта',
    invalidCode: 'Неверный код',
    required: 'Заполните обязательные поля',
    retry: 'Повторить',
    language: 'Язык',
    emailError: 'Адрес неверен или уже зарегистрирован',
    shortPassword: 'Используйте не менее 8 символов',
    darkMode: 'Тёмная тема',
    menu: 'Меню',
    empty: 'Нет данных',
    unknown: 'Проверьте результат перед повторной попыткой',
  },
  'fa-IR': {
    wait: 'برای درخواست دوبارهٔ کد کمی صبر کنید',
    loading: 'در حال بارگذاری…',
    invalidLogin: 'ایمیل یا رمز عبور اشتباه است',
    expiredLink: 'لینک نامعتبر یا منقضی شده است',
    closed: 'ثبت‌نام بسته است',
    invalidCode: 'کد نامعتبر است',
    required: 'فیلدهای الزامی را تکمیل کنید',
    retry: 'تلاش دوباره',
    language: 'زبان',
    emailError: 'ایمیل نامعتبر یا قبلاً ثبت شده است',
    shortPassword: 'رمز عبور باید حداقل ۸ نویسه باشد',
    darkMode: 'حالت تیره',
    menu: 'منو',
    empty: 'داده‌ای وجود ندارد',
    unknown: 'قبل از تکرار، نتیجه را بررسی کنید',
  },
  'ja-JP': {
    wait: '再送信まで少々お待ちください',
    loading: '読み込み中…',
    invalidLogin: 'メールアドレスかパスワードが違います',
    expiredLink: '無効または期限切れのリンク',
    closed: '登録は終了しました',
    invalidCode: 'コードが無効です',
    required: '必須項目を入力してください',
    retry: '再試行',
    language: '言語',
    emailError: '無効または登録済みのメールアドレス',
    shortPassword: '8文字以上入力してください',
    darkMode: 'ダークモード',
    menu: 'メニュー',
    empty: 'データなし',
    unknown: '再試行前に結果を確認してください',
  },
  'ko-KR': {
    wait: '코드를 다시 요청하기 전에 기다려 주세요',
    loading: '불러오는 중…',
    invalidLogin: '이메일 또는 비밀번호가 틀렸습니다',
    expiredLink: '유효하지 않거나 만료된 링크',
    closed: '회원가입이 마감되었습니다',
    invalidCode: '유효하지 않은 코드',
    required: '필수 항목을 입력하세요',
    retry: '다시 시도',
    language: '언어',
    emailError: '잘못되었거나 등록된 이메일',
    shortPassword: '8자 이상 입력하세요',
    darkMode: '다크 모드',
    menu: '메뉴',
    empty: '데이터 없음',
    unknown: '재시도 전에 결과를 확인하세요',
  },
  'vi-VN': {
    wait: 'Vui lòng đợi trước khi yêu cầu mã mới',
    loading: 'Đang tải…',
    invalidLogin: 'Sai email hoặc mật khẩu',
    expiredLink: 'Liên kết không hợp lệ hoặc hết hạn',
    closed: 'Đã đóng đăng ký',
    invalidCode: 'Mã không hợp lệ',
    required: 'Điền các mục bắt buộc',
    retry: 'Thử lại',
    language: 'Ngôn ngữ',
    emailError: 'Email không hợp lệ hoặc đã đăng ký',
    shortPassword: 'Nhập ít nhất 8 ký tự',
    darkMode: 'Chế độ tối',
    menu: 'Menu',
    empty: 'Không có dữ liệu',
    unknown: 'Kiểm tra kết quả trước khi thử lại',
  },
  'zh-CN': {
    wait: '请稍后再请求验证码',
    loading: '加载中…',
    invalidLogin: '邮箱或密码错误',
    expiredLink: '链接无效或已过期',
    closed: '已关闭注册',
    invalidCode: '代码无效',
    required: '请填写必填项',
    retry: '重试',
    language: '语言',
    emailError: '邮箱无效或已注册',
    shortPassword: '请至少输入8个字符',
    darkMode: '暗色模式',
    menu: '菜单',
    empty: '暂无数据',
    unknown: '请先确认操作结果再重试',
  },
  'zh-TW': {
    wait: '請稍後再請求驗證碼',
    loading: '載入中…',
    invalidLogin: '電子郵件或密碼錯誤',
    expiredLink: '連結無效或已過期',
    closed: '已關閉註冊',
    invalidCode: '代碼無效',
    required: '請填寫必填欄位',
    retry: '重試',
    language: '語言',
    emailError: '電子郵件無效或已註冊',
    shortPassword: '請至少輸入8個字元',
    darkMode: '深色模式',
    menu: '選單',
    empty: '暫無資料',
    unknown: '請先確認操作結果再重試',
  },
}[locale]
const aliases: Record<string, string> = {
  error: '请求失败', agreeTerms: '请同意服务条款',
}
const persian: Record<string,string> = {
  'subscribeNow':'اشتراک بخرید', 'renewNow':'اشتراک را تمدید کنید',
}

export function t(key: string, params: Record<string, string | number> = {}): string {
  const dict = window.settings.i18n
  const id = aliases[key] ?? key
  const text = (locale === 'fa-IR' && persian[id]) || labels[key] || dict?.[locale]?.[id] || dict?.['en-US']?.[id] || id
  return text.replace(/\{(\w+)\}/g, (original, name: string) => String(params[name] ?? original))
}
