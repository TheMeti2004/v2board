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
  error: '请求失败', passwordMismatch: '两次密码输入不同', agreeTerms: '请同意服务条款',
}
const persian: Record<string,string> = {
  '全部':'همه', '按周期':'دوره‌ای', '按流量':'حجمی', '配置订阅':'تنظیم اشتراک',
  '订单详情':'جزئیات سفارش', '创建时间':'زمان ثبت', '关闭订单':'لغو سفارش',
  '绑定Telegram':'اتصال به تلگرام', '向机器人发送你的':'دستور زیر را برای ربات بفرستید',
  '确认':'تأیید', '请输入旧密码':'رمز عبور فعلی را وارد کنید', '请输入新密码':'رمز عبور جدید را وارد کنید',
  '流量明细':'جزئیات مصرف', '仪表盘':'داشبورد', '两次密码输入不同':'رمزهای عبور یکسان نیستند',
  '两次新密码输入不同':'رمزهای عبور جدید یکسان نیستند', '我的工单':'تیکت‌های من', '我的订单':'سفارش‌های من',
  '我的邀请':'دعوت‌های من', '使用文档':'راهنما', '公告':'اطلاعیه‌ها', '该订阅长期有效':'این اشتراک تاریخ انقضا ندارد',
  '快速将节点导入对应客户端进行使用':'نودها را به برنامهٔ دلخواه اضافه کنید', '对您当前的订阅进行续费':'اعتبار اشتراک فعلی را بیشتر کنید',
  '遇到问题':'نیاز به راهنمایی دارید؟', '遇到问题可以通过工单与我们沟通':'از طریق تیکت با پشتیبانی در تماس باشید',
  '已用 {used} / 总计 {total}':'مصرف ⁦{used}⁩ از ⁦{total}⁩', '在线设备 {alive_ip}/{device_limit}':'· دستگاه‌های آنلاین ⁦{alive_ip}/{device_limit}⁩',
  '于 {date} 到期，距离到期还有 {day} 天。':'تا ⁦{date}⁩ معتبر است. {day} روز باقی مانده است. ',
  '已用流量将在 {reset_day} 日后重置':'حجم مصرفی {reset_day} روز دیگر صفر می‌شود.',
  '充值':'شارژ حساب', '兑换':'استفاده از کارت', '请输入礼品卡':'کد کارت هدیه را وارد کنید', '修改密码':'تغییر رمز عبور',
  '实际上行':'آپلود واقعی', '实际下行':'دانلود واقعی', '记录时间':'تاریخ ثبت', '合计':'مجموع', '扣费倍率':'ضریب مصرف',
  '公式：(实际上行 + 实际下行) x 扣费倍率 = 扣除流量':'(آپلود واقعی + دانلود واقعی) × ضریب مصرف = حجم کسرشده',
  '流量明细仅保留近月数据以供查询。':'فقط جزئیات مصرف ماه جاری نمایش داده می‌شود.',
  '节点五分钟内节点在线情况':'وضعیت نود در پنج دقیقهٔ اخیر', '使用的流量将乘以倍率进行扣除':'حجم مصرفی در این ضریب ضرب می‌شود.',
  '没有可用节点，如果您未订阅或已过期请':'نودی در دسترس نیست. اگر اشتراک فعال ندارید، لطفاً',
  '确定重置当前已用流量？':'بستهٔ بازنشانی حجم مصرفی را می‌خرید؟',
  '点击「确定」将会跳转到收银台，支付订单后系统将会清空您当月已使用流量。':'با تأیید به صفحهٔ پرداخت می‌روید. پس از پرداخت، مصرف این ماه صفر می‌شود.',
  '确定':'تأیید', '关闭':'بستن', '邮箱验证码':'کد تأیید ایمیل', '我的钱包(仅消费)':'کیف پول من (فقط برای خرید)',
  '节点状态':'وضعیت نودها', '忘记密码':'فراموشی رمز عبور', '名称':'نام نود', '倍率':'ضریب مصرف',
  'subscribeNow':'اشتراک بخرید', 'renewNow':'اشتراک را تمدید کنید',
}

export function t(key: string, params: Record<string, string | number> = {}): string {
  const dict = window.settings.i18n
  const id = aliases[key] ?? key
  const text = (locale === 'fa-IR' && persian[id]) || labels[key]?.[codes.indexOf(locale)] || dict?.[locale]?.[id] || dict?.['en-US']?.[id] || id
  return text.replace(/\{(\w+)\}/g, (original, name: string) => String(params[name] ?? original))
}
