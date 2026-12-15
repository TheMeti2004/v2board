import { tr } from '../../api'

// The provider form API supplies Chinese labels and hints alongside the actual configuration.
const labels: Record<string, [string, string]> = {
    'API 地址': ['API URL', 'نشانی API'],
    'API接口所在网址(包含最后的斜杠)': ['API URL with trailing slash', 'نشانی API با اسلش پایانی'],
    'WebHook 密钥签名': ['Webhook signing secret', 'کلید امضای وب‌هوک'],
    'WebHook密钥签名': ['Webhook signing secret', 'کلید امضای وب‌هوک'],
    '交易类型': ['Transaction type', 'نوع تراکنش'],
    '代币': ['Token', 'توکن'],
    '商户号': ['Merchant ID', 'شناسهٔ پذیرنده'],
    '接口地址': ['API URL', 'نشانی API'],
    '支付宝APPID': ['Alipay app ID', 'شناسهٔ برنامهٔ Alipay'],
    '支付宝公钥': ['Alipay public key', 'کلید عمومی Alipay'],
    '支付宝私钥': ['Alipay private key', 'کلید خصوصی Alipay'],
    '支付方式 UUID': ['Payment method UUID', 'شناسهٔ UUID روش پرداخت'],
    '支付方式': ['Payment method', 'روش پرداخت'],
    '法币': ['Fiat currency', 'ارز رسمی'],
    '网络': ['Network', 'شبکه'],
    '自定义商品名称': ['Custom product name', 'نام دلخواه محصول'],
    '自定义字段名称': ['Custom field name', 'نام فیلد دلخواه'],
    '货币代码': ['Currency code', 'کد ارز'],
    '货币单位': ['Currency', 'واحد پول'],
    'API 公钥': ['Public API key', 'کلید عمومی API'],
    'API 密钥': ['Secret API key', 'کلید خصوصی API'],
    'Epusdt API 接口地址(例如: https://xxx.com)': ['Epusdt API URL', 'نشانی API در Epusdt'],
    'Epusdt 后台的 pid': ['PID from Epusdt settings', 'شناسهٔ PID در تنظیمات Epusdt'],
    'Epusdt 后台的 secret_key': ['Secret key from Epusdt settings', 'کلید خصوصی در تنظیمات Epusdt'],
    'Paytaro 商户后台 → 应用管理 → 应用 → 付款方式 → 复制对应支付方式的 UUID（每个支付方式添加一条支付配置）':
        ['Copy the UUID from the app’s payment methods in Paytaro. Add each method separately.',
            'شناسهٔ UUID را از روش‌های پرداخت برنامه در پنل Paytaro کپی کنید. هر روش را جداگانه اضافه کنید.'],
    'Paytaro 应用的 App ID；': ['Paytaro app ID', 'شناسهٔ برنامهٔ Paytaro'],
    'Paytaro 应用的 App Secret；': ['Paytaro app secret', 'کلید خصوصی برنامهٔ Paytaro'],
    '个人设置中的API KEY(非商店设置中的)': ['API key from your personal settings', 'کلید API از تنظیمات شخصی'],
    '例如可设置为“联系方式”，以便及时与客户取得联系': ['For example, “Contact details”', 'برای نمونه «اطلاعات تماس»'],
    '商户 ID，填写您在 Account Settings 中得到的 ID': ['Merchant ID from Account Settings', 'شناسهٔ پذیرنده از تنظیمات حساب'],
    '商户 ID': ['Merchant ID', 'شناسهٔ پذیرنده'],
    '商户密钥': ['Merchant secret', 'کلید خصوصی پذیرنده'],
    '填写您的货币代码（大写），建议与 Merchant Settings 中的值相同':
        ['Uppercase currency code from Merchant Settings', 'کد ارز با حروف بزرگ از تنظیمات پذیرنده'],
    '将会体现在支付宝账单中': ['Shown on the Alipay bill', 'در صورت‌حساب Alipay نمایش داده می‌شود'],
    '微信支付商户号': ['WeChat Pay merchant ID', 'شناسهٔ پذیرندهٔ WeChat Pay'],
    '必填：alipay 或 wxpay；MAPI 不允许留空': ['Required for MAPI. Enter alipay or wxpay.', 'برای MAPI باید alipay یا wxpay وارد شود.'],
    '您的 BEPUSDT API Token': ['BEPUSDT API token', 'توکن API در BEPUSDT'],
    '您的 BEPUSDT API 接口地址(例如: https://xxx.com)': ['BEPUSDT API URL', 'نشانی API در BEPUSDT'],
    '您的 BEPUSDT 交易类型': ['BEPUSDT transaction type', 'نوع تراکنش BEPUSDT'],
    '支付站点根地址，例如：https://pay.xxxxxx.com': ['Payment site root URL', 'نشانی اصلی سایت پرداخت'],
    '支付类型，如: alipay, wxpay, qqpay': ['For example, alipay, wxpay or qqpay', 'برای نمونه alipay، wxpay یا qqpay'],
    '留空时进入 GMPay 选择链路界面，填写时按该网络直接发起订单':
        ['Leave blank to choose a network in GMPay.', 'برای انتخاب شبکه در GMPay خالی بگذارید.'],
    '绑定微信支付商户的APPID': ['App ID linked to the WeChat Pay merchant', 'شناسهٔ برنامهٔ متصل به پذیرندهٔ WeChat Pay'],
    '请使用符合ISO 4217标准的三位字母，例如GBP': ['Three-letter ISO 4217 code, e.g. GBP', 'کد سه‌حرفی ISO 4217 مانند GBP'],
    '请输入alipay, wechat_pay, cards': ['Enter alipay, wechat_pay, cards', 'alipay، wechat_pay یا cards را وارد کنید'],
    '通知密钥，填写您在 Merchant Settings 中自行设置的值': ['IPN secret from Merchant Settings', 'کلید اعلان از تنظیمات پذیرنده'],
    '默认 cny': ['Defaults to cny', 'پیش‌فرض cny'],
    '默认 usdt': ['Defaults to usdt', 'پیش‌فرض usdt'],
}

export function gatewayText(text: string) {
    const pair = Object.hasOwn(labels, text) && labels[text]
    return pair ? tr(...pair, text) : text
}
