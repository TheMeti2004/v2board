import { languages, locale, t } from '../../i18n'

// The theme uses the same Persian word for cancelling and withdrawing funds.
const persian: Record<string, string> = {
  '划转': 'انتقال', '推广佣金提现': 'برداشت کمیسیون', '申请提现': 'درخواست برداشت',
  '当前剩余佣金': 'ماندهٔ کمیسیون', '当前推广佣金余额': 'ماندهٔ کمیسیون',
  '推广佣金划转至余额': 'انتقال کمیسیون به کیف پول', '划转金额': 'مبلغ انتقال',
  '划转后的余额仅用于{title}消费使用': 'مبلغ منتقل‌شده فقط برای خرید از {title} قابل استفاده است.',
  '请输入需要划转到余额的金额': 'مبلغ انتقال به کیف پول را وارد کنید',
  '确认中的佣金': 'کمیسیون در انتظار تأیید', '发放时间': 'زمان واریز', '累计获得佣金': 'کل کمیسیون دریافتی',
  '三级分销比例': 'نرخ کمیسیون سه‌سطحی', '生成邀请码': 'ساخت کد دعوت',
  '您邀请的用户再次邀请用户将按照订单金额乘以分销等级的比例进行分成。': 'اگر کاربران دعوت‌شده افراد دیگری را دعوت کنند، سهم شما بر اساس مبلغ سفارش و نرخ هر سطح محاسبه می‌شود.',
}

export function inviteText(id: string) {
  return t(locale === 'fa-IR' ? persian[id] ?? id : id, { title: window.settings.title })
}

// Additional states in language selector order.
const labels = {
  people: ['', ' نفر', '人', '명', ' người', '人', '人'],
  quota: ['Invitation code limit reached', 'به سقف تعداد کدهای دعوت رسیده‌اید.', '招待コードの発行上限に達しました', '초대 코드 생성 한도에 도달했습니다', 'Đã đạt giới hạn mã mời', '已达到邀请码生成上限', '已達邀請碼生成上限'],
  created: ['Invitation code generated', 'کد دعوت ساخته شد.', '招待コードを発行しました', '초대 코드를 생성했습니다', 'Đã tạo mã mời', '邀请码已生成', '邀請碼已生成'],
  insufficient: ['Insufficient commission balance', 'ماندهٔ کمیسیون کافی نیست.', 'コミッション残高が不足しています', '수수료 잔액이 부족합니다', 'Không đủ số dư hoa hồng', '推广佣金余额不足', '推廣佣金餘額不足'],
  amount: ['Enter a positive amount with up to two decimal places.', 'مبلغی مثبت با حداکثر دو رقم اعشار وارد کنید.', '小数点以下2桁までの正の金額を入力してください。', '소수점 두 자리까지 양수를 입력하세요.', 'Nhập số tiền dương có tối đa hai chữ số thập phân.', '请输入正数金额，最多两位小数。', '請輸入正數金額，最多兩位小數。'],
  transferred: ['Commission transferred', 'کمیسیون به کیف پول منتقل شد.', 'コミッションを振り替えました', '수수료를 이체했습니다', 'Đã chuyển hoa hồng', '佣金已划转', '佣金已劃轉'],
  method: ['Withdrawal method unavailable', 'روش برداشت در دسترس نیست.', '出金方法を利用できません', '출금 방법을 사용할 수 없습니다', 'Phương thức rút tiền không khả dụng', '提现方式不可用', '提現方式不可用'],
  minimum: ['Minimum withdrawal', 'حداقل مبلغ برداشت', '最低出金額', '최소 출금액', 'Số tiền rút tối thiểu', '最低提现金额', '最低提現金額'],
  checked: ['I checked the result. Refresh balance', 'نتیجه را بررسی کردم. مانده را به‌روز کنید', '結果を確認しました。残高を更新', '결과를 확인했습니다. 잔액 새로고침', 'Đã kiểm tra kết quả. Cập nhật số dư', '已确认结果，刷新余额', '已確認結果，更新餘額'],
  previous: ['Previous page', 'صفحهٔ قبل', '前のページ', '이전 페이지', 'Trang trước', '上一页', '上一頁'],
  next: ['Next page', 'صفحهٔ بعد', '次のページ', '다음 페이지', 'Trang sau', '下一页', '下一頁'],
  page: ['page', 'صفحه', 'ページ', '페이지', 'trang', '页', '頁'],
  pageSize: ['Rows per page', 'تعداد ردیف در صفحه', 'ページごとの件数', '페이지당 행 수', 'Số dòng mỗi trang', '每页条数', '每頁筆數'],
} as const
const language = Object.keys(languages).indexOf(locale)

export function label(key: keyof typeof labels) {
  return labels[key][language] ?? labels[key][0]
}
