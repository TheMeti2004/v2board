export const languages = {
  'en-US': 'English', 'fa-IR': 'فارسی', 'ja-JP': '日本語', 'ko-KR': '한국어',
  'vi-VN': 'Tiếng Việt', 'zh-CN': '简体中文', 'zh-TW': '繁體中文',
}
export type Locale = keyof typeof languages
const codes = Object.keys(languages) as Locale[]
const supported = (value: string | null | undefined): value is Locale => codes.some(code => code === value)

export function initialLocale(cookie: string, saved: string | null, browser: string): Locale {
  const preferred = /(?:^|;\s*)i18n=([^;]+)/.exec(cookie)?.[1]
  if (supported(preferred)) return preferred
  // The legacy bootstrap normalizes these browser languages even with umi_locale set.
  const detected: Record<string, Locale> = { en:'en-US', zh:'zh-CN', ja:'ja-JP', vi:'vi-VN', ko:'ko-KR' }
  return detected[browser.split('-')[0]!] ?? (supported(saved) ? saved : supported(browser) ? browser : 'zh-CN')
}

export const locale = initialLocale(document.cookie, localStorage.getItem('umi_locale'), navigator.language)
export const rtl = locale === 'fa-IR'

export function setLanguage(next: string) {
  if (!supported(next)) return
  localStorage.setItem('umi_locale', next)
  document.cookie = 'i18n=' + next + '; Max-Age=31536000; Path=/; SameSite=Lax'
  if (next !== locale) location.reload()
}

const labels: Record<string, [string,string,string,string,string,string,string]> = {
  wait: ['Please wait before requesting another code','برای درخواست دوبارهٔ کد کمی صبر کنید','再送信まで少々お待ちください','코드를 다시 요청하기 전에 기다려 주세요','Vui lòng đợi trước khi yêu cầu mã mới','请稍后再请求验证码','請稍後再請求驗證碼'],
  loading: ['Loading…','در حال بارگذاری…','読み込み中…','불러오는 중…','Đang tải…','加载中…','載入中…'],
  invalidLogin: ['Incorrect email or password','ایمیل یا رمز عبور اشتباه است','メールアドレスかパスワードが違います','이메일 또는 비밀번호가 틀렸습니다','Sai email hoặc mật khẩu','邮箱或密码错误','電子郵件或密碼錯誤'],
  expiredLink: ['Invalid or expired link','لینک نامعتبر یا منقضی شده است','無効または期限切れのリンク','유효하지 않거나 만료된 링크','Liên kết không hợp lệ hoặc hết hạn','链接无效或已过期','連結無效或已過期'],
  closed: ['Registration is closed','ثبت‌نام بسته است','登録は終了しました','회원가입이 마감되었습니다','Đã đóng đăng ký','已关闭注册','已關閉註冊'],
  invalidCode: ['Invalid code','کد نامعتبر است','コードが無効です','유효하지 않은 코드','Mã không hợp lệ','代码无效','代碼無效'],
  required: ['Complete the required fields','فیلدهای الزامی را تکمیل کنید','必須項目を入力してください','필수 항목을 입력하세요','Điền các mục bắt buộc','请填写必填项','請填寫必填欄位'],
  retry: ['Retry','تلاش دوباره','再試行','다시 시도','Thử lại','重试','重試'],
  language: ['Language','زبان','言語','언어','Ngôn ngữ','语言','語言'],
  emailError: ['Invalid or already registered email','ایمیل نامعتبر یا قبلاً ثبت شده است','無効または登録済みのメールアドレス','잘못되었거나 등록된 이메일','Email không hợp lệ hoặc đã đăng ký','邮箱无效或已注册','電子郵件無效或已註冊'],
  shortPassword: ['Use at least 8 characters','رمز عبور باید حداقل ۸ نویسه باشد','8文字以上入力してください','8자 이상 입력하세요','Nhập ít nhất 8 ký tự','请至少输入8个字符','請至少輸入8個字元'],
  darkMode: ['Dark mode','حالت تیره','ダークモード','다크 모드','Chế độ tối','暗色模式','深色模式'],
  menu: ['Menu','منو','メニュー','메뉴','Menu','菜单','選單'],
  empty: ['No data','داده‌ای وجود ندارد','データなし','데이터 없음','Không có dữ liệu','暂无数据','暫無資料'],
  unknown: ['Check the result before trying again','قبل از تکرار، نتیجه را بررسی کنید','再試行前に結果を確認してください','재시도 전에 결과를 확인하세요','Kiểm tra kết quả trước khi thử lại','请先确认操作结果再重试','請先確認操作結果再重試'],
}
const aliases: Record<string, string> = {
  error: '请求失败', agreeTerms: '请同意服务条款',
}
const persian: Record<string,string> = {
  'subscribeNow':'اشتراک بخرید', 'renewNow':'اشتراک را تمدید کنید',
}

export function t(key: string, params: Record<string, string | number> = {}): string {
  const dict = window.settings.i18n
  const id = aliases[key] ?? key
  const text = (locale === 'fa-IR' && persian[id]) || labels[key]?.[codes.indexOf(locale)] || dict?.[locale]?.[id] || dict?.['en-US']?.[id] || id
  return text.replace(/\{(\w+)\}/g, (original, name: string) => String(params[name] ?? original))
}
