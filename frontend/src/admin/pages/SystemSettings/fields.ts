// Static strings use the admin dictionaries. Option values and field names match ConfigSave.
export const tabs = {
    site: '站点', safe: '安全', subscribe: '订阅', deposit: '充值', ticket: '工单',
    invite: '邀请&佣金', frontend: '个性化', server: '节点', email: '邮件', telegram: 'Telegram', app: 'APP',
}
export type Tab = keyof typeof tabs
export type Values = Record<string, string>
export type Option = [string, string]
export type Action = 'test-mail' | 'webhook'

export interface Field {
    name: string
    title: string
    hint?: string
    placeholder?: string
    kind?: 'secret' | 'switch' | 'appearance' | 'url' | 'urls' | 'list' | 'integer' | 'number' | 'select'
    options?: Option[] | 'plans' | 'templates'
    when?: (values: Values) => boolean
    nullable?: boolean
    unit?: string
    download?: string
    action?: Action
}

const events: Option[] = [['0', '不执行任何动作'], ['1', '重置用户流量']]
const distribution = (values: Values) => values.commission_distribution_enable === '1'
const registration = (values: Values) => values.register_limit_by_ip_enable === '1'
const password = (values: Values) => values.password_limit_enable === '1'
const captcha = (values: Values) => values.recaptcha_enable === '1'

export const fields: Record<Tab, Field[]> = {
    site: [
        { name: 'app_name', title: '站点名称', hint: '用于显示需要站点名称的地方。', placeholder: '请输入站点名称' },
        { name: 'app_description', title: '站点描述', hint: '用于显示需要站点描述的地方。', placeholder: '请输入站点描述' },
        { name: 'app_url', title: '站点网址', kind: 'url', hint: '当前网站最新网址，将会在邮件等需要用于网址处体现。', placeholder: '请输入站点URL，末尾不要/' },
        { name: 'force_https', title: '强制HTTPS', kind: 'switch', hint: '当站点没有使用HTTPS，CDN或反代开启强制HTTPS时需要开启。' },
        { name: 'logo', title: 'LOGO', kind: 'url', hint: '用于显示需要LOGO的地方。', placeholder: '请输入LOGO URL，末尾不要/' },
        { name: 'subscribe_url', title: '订阅URL', kind: 'urls',
            hint: '用于订阅所使用，留空则为站点URL。如需多个订阅URL随机获取请使用逗号进行分割。', placeholder: '请输入订阅URL，末尾不要/。逗号分割支持多域名' },
        { name: 'subscribe_path', title: '订阅路径', hint: '用于订阅所使用，留空则为/api/v1/client/subscribe。如需更换不同的订阅路径请设置。', placeholder: '/api/v1/client/subscribe' },
        { name: 'tos_url', title: '用户条款(TOS)URL', kind: 'url', hint: '用于跳转到用户条款(TOS)', placeholder: '请输入用户条款URL，末尾不要/' },
        { name: 'stop_register', title: '停止新用户注册', kind: 'switch', hint: '开启后任何人都将无法进行注册。' },
        { name: 'try_out_plan_id', title: '注册试用', kind: 'select', options: 'plans',
            hint: '选择需要试用的订阅，如果没有选项请先前往订阅管理添加。', placeholder: '请选择试用订阅' },
        { name: 'try_out_hour', title: '试用时间(小时)', kind: 'number', when: values => Number(values.try_out_plan_id) > 0 },
        { name: 'currency', title: '货币单位', hint: '仅用于展示使用，更改后系统中所有的货币单位都将发生变更。', placeholder: 'CNY' },
        { name: 'currency_symbol', title: '货币符号', hint: '仅用于展示使用，更改后系统中所有的货币单位都将发生变更。', placeholder: '¥' },
    ],
    safe: [
        { name: 'email_verify', title: '邮箱验证', kind: 'switch', hint: '开启后将会强制要求用户进行邮箱验证。' },
        { name: 'email_gmail_limit_enable', title: '禁止使用Gmail多别名', kind: 'switch', hint: '开启后Gmail多别名将无法注册。' },
        { name: 'safe_mode_enable', title: '安全模式', kind: 'switch', hint: '开启后除了站点URL以外的绑定本站点的域名访问都将会被403。' },
        { name: 'secure_path', title: '后台路径', kind: 'secret', hint: '后台管理路径，修改后将会改变原有的admin路径' },
        { name: 'email_whitelist_enable', title: '邮箱后缀白名单', kind: 'switch', hint: '开启后在名单中的邮箱后缀才允许进行注册。' },
        { name: 'email_whitelist_suffix', title: '白名单后缀', kind: 'list', when: values => values.email_whitelist_enable === '1',
            hint: '请使用逗号进行分割，如：qq.com,gmail.com。', placeholder: '请输入后缀域名，逗号分割 如：qq.com,gmail.com' },
        { name: 'recaptcha_enable', title: '防机器人', kind: 'switch', hint: '开启后将会使用Google reCAPTCHA防止机器人。' },
        { name: 'recaptcha_key', title: '密钥', kind: 'secret', when: captcha, hint: '在Google reCAPTCHA申请的密钥。' },
        { name: 'recaptcha_site_key', title: '网站密钥', kind: 'secret', when: captcha, hint: '在Google reCAPTCH申请的网站密钥。' },
        { name: 'register_limit_by_ip_enable', title: 'IP注册限制', kind: 'switch',
            hint: '开启后如果IP注册账户达到规则要求将会被限制注册，请注意IP判断可能因为CDN或前置代理导致问题。' },
        { name: 'register_limit_count', title: '次数', kind: 'integer', when: registration, hint: '达到注册次数后开启惩罚。' },
        { name: 'register_limit_expire', title: '惩罚时间(分钟)', kind: 'integer', when: registration, hint: '需要等待惩罚时间过后才可以再次注册。' },
        { name: 'password_limit_enable', title: '防爆破限制', kind: 'switch', hint: '开启后如果该账户尝试登陆失败次数过多将会被限制。' },
        { name: 'password_limit_count', title: '次数', kind: 'integer', when: password, hint: '达到失败次数后开启惩罚。' },
        { name: 'password_limit_expire', title: '惩罚时间(分钟)', kind: 'integer', when: password, hint: '需要等待惩罚时间过后才可以再次登陆。' },
    ],
    subscribe: [
        { name: 'plan_change_enable', title: '允许用户更改订阅', kind: 'switch', hint: '开启后用户将会可以对订阅计划进行变更。' },
        { name: 'reset_traffic_method', title: '月流量重置方式', kind: 'select', hint: '全局流量重置方式，默认每月1号。可以在订阅管理为订阅单独设置。',
            placeholder: '请选择订阅重置方式', options: [['0', '每月1号'], ['1', '按月重置'], ['2', '不重置'], ['3', '每年1月1日'], ['4', '按年重置']] },
        { name: 'surplus_enable', title: '开启折抵方案', kind: 'switch', hint: '开启后用户更换订阅将会由系统对原有订阅进行折抵，方案参考文档。' },
        { name: 'allow_new_period', title: '允许提前开启流量周期', kind: 'switch',
            hint: '开启后用户流量用尽时可以选择扣除订阅时长为代价重置流量，按月重置时扣除本周期剩余订阅时长，每月1号重置时扣除整月时间30天。' },
        { name: 'new_order_event_id', title: '当订阅新购时触发事件', kind: 'select', hint: '新购订阅完成时将触发该任务。', options: events, placeholder: '请选择事件' },
        { name: 'renew_order_event_id', title: '当订阅续费时触发事件', kind: 'select', hint: '续费订阅完成时将触发该任务。', options: events, placeholder: '请选择事件' },
        { name: 'change_order_event_id', title: '当订阅变更时触发事件', kind: 'select', hint: '变更订阅完成时将触发该任务。', options: events, placeholder: '请选择事件' },
        { name: 'show_info_to_server_enable', title: '在订阅中展示订阅信息', kind: 'switch', hint: '开启后将会在用户订阅节点时输出订阅信息。' },
        { name: 'show_subscribe_method', title: '订阅链接生效模式', kind: 'select', hint: '用户获取订阅链接后的有效期。',
            options: [['0', '永久有效'], ['1', '一次性有效'], ['2', '限时有效']] },
        { name: 'show_subscribe_expire', title: '订阅链接有效时间(分钟)', kind: 'integer', nullable: true,
            when: values => values.show_subscribe_method === '2', hint: '订阅链接获取后经过该时间将失效。' },
    ],
    deposit: [
        { name: 'deposit_bounus', title: '充值奖励', kind: 'list', hint: '充值一定金额可以获得的奖励。', placeholder: '请输入 充值金额:奖励金额,逗号分割\n如 50:18,100:38, 200:88' },
    ],
    ticket: [
        { name: 'ticket_status', title: '工单设置', kind: 'select', hint: '请选择工单的状态。',
            options: [['0', '完全开放工单'], ['1', '仅限有付费订单用户'], ['2', '完全禁止工单']] },
    ],
    invite: [
        { name: 'invite_force', title: '开启强制邀请', kind: 'switch', hint: '开启后只有被邀请的用户才可以进行注册。' },
        { name: 'invite_commission', title: '邀请佣金百分比', kind: 'integer', hint: '默认全局的佣金分配比例，你可以在用户管理单独配置单个比例。' },
        { name: 'invite_gen_limit', title: '用户可创建邀请码上限', kind: 'integer' },
        { name: 'invite_never_expire', title: '邀请码永不失效', kind: 'switch', hint: '开启后邀请码被使用后将不会失效，否则使用过后即失效。' },
        { name: 'commission_first_time_enable', title: '佣金仅首次发放', kind: 'switch', hint: '开启后被邀请人首次支付时才会产生佣金，可以在用户管理对用户进行单独配置。' },
        { name: 'commission_auto_check_enable', title: '佣金自动确认', kind: 'switch', hint: '开启后佣金将会在订单完成3日后自动进行确认。' },
        { name: 'commission_withdraw_limit', title: '提现单申请门槛(元)', kind: 'number', nullable: true, hint: '小于门槛金额的提现单将不会被提交。' },
        { name: 'commission_withdraw_method', title: '提现方式', kind: 'list', hint: '可以支持的提现方式。', placeholder: '请输入后缀域名，逗号分割 如：支付宝,USDT,贝宝' },
        { name: 'withdraw_close_enable', title: '关闭提现', kind: 'switch', hint: '关闭后将禁止用户申请提现，且邀请佣金将会直接进入用户余额。' },
        { name: 'commission_distribution_enable', title: '三级分销', kind: 'switch', hint: '开启后将佣金将按照设置的3成比例进行分成，三成比例合计请不要>100%。' },
        { name: 'commission_distribution_l1', title: '一级邀请人比例', kind: 'number', nullable: true, when: distribution, placeholder: '请输入比例如：50' },
        { name: 'commission_distribution_l2', title: '二级邀请人比例', kind: 'number', nullable: true, when: distribution, placeholder: '请输入比例如：30' },
        { name: 'commission_distribution_l3', title: '三级邀请人比例', kind: 'number', nullable: true, when: distribution, placeholder: '请输入比例如：20' },
    ],
    frontend: [
        { name: 'frontend_theme_sidebar', title: '边栏风格', kind: 'appearance' },
        { name: 'frontend_theme_header', title: '头部风格', kind: 'appearance' },
        { name: 'frontend_theme_color', title: '主题色', kind: 'select', options: [['default', '默认'], ['black', '黑色'], ['darkblue', '暗蓝色'], ['green', '奶绿色']] },
        { name: 'frontend_background_url', title: '背景', kind: 'url', hint: '将会在后台登录页面进行展示。', placeholder: 'https://…/wallpaper.png' },
    ],
    server: [
        { name: 'server_api_url', title: '节点对接API地址', hint: 'v2node节点一键对接专用地址。' },
        { name: 'server_token', title: '通讯密钥', kind: 'secret', hint: 'V2board与节点通讯的密钥，以便数据不会被他人获取。' },
        { name: 'server_pull_interval', title: '节点拉取动作轮询间隔', kind: 'integer', unit: '秒', hint: '节点从面板获取数据的间隔频率。' },
        { name: 'server_push_interval', title: '节点推送动作轮询间隔', kind: 'integer', unit: '秒', hint: '节点推送数据到面板的间隔频率。' },
        { name: 'server_node_report_min_traffic', title: '节点用户流量上报最低阈值', kind: 'integer', unit: 'Kb', hint: '每次推送动作仅累计使用流量高于阈值的用户信息会被上报，未上报流量会累计' },
        { name: 'server_device_online_min_traffic', title: '节点用户设备数统计最低阈值', kind: 'integer', unit: 'Kb', hint: '每次推送动作仅上报流量高于阈值的在线设备IP地址会被节点统计' },
        { name: 'device_limit_mode', title: '全局设备数限制采用宽松模式', kind: 'switch', hint: '开启后同一IP地址使用多个节点只统计为一个设备' },
    ],
    email: [
        { name: 'email_host', title: 'SMTP服务器地址', hint: '由邮件服务商提供的服务地址' },
        { name: 'email_port', title: 'SMTP服务端口', hint: '常见的端口有25, 465, 587' },
        { name: 'email_encryption', title: 'SMTP加密方式', hint: '465端口加密方式一般为SSL，587端口加密方式一般为TLS' },
        { name: 'email_username', title: 'SMTP账号', hint: '由邮件服务商提供的账号' },
        { name: 'email_password', title: 'SMTP密码', kind: 'secret', hint: '由邮件服务商提供的密码' },
        { name: 'email_from_address', title: '发件地址', hint: '由邮件服务商提供的发件地址' },
        { name: 'email_template', title: '邮件模板', kind: 'select', options: 'templates', hint: '你可以在文档查看如何自定义邮件模板' },
        { name: 'test-mail', action: 'test-mail', title: '发送测试邮件', hint: '邮件将会发送到当前登陆用户邮箱' },
    ],
    telegram: [
        { name: 'telegram_bot_token', title: '机器人Token', kind: 'secret', hint: '请输入由Botfather提供的token。' },
        { name: 'webhook', action: 'webhook', title: '设置Webhook', hint: '对机器人进行Webhook设置，不设置将无法收到Telegram通知。' },
        { name: 'telegram_bot_enable', title: '开启机器人通知', kind: 'switch', hint: '开启后bot将会对绑定了telegram的管理员和用户进行基础通知。' },
        { name: 'telegram_discuss_link', title: '群组地址', kind: 'url', hint: '填写后将会在用户端展示，或者被用于需要的地方。', placeholder: 'https://t.me/…' },
    ],
    app: [
        { name: 'windows_version', title: 'Windows', hint: 'Windows端版本号及下载地址', download: 'windows_download_url' },
        { name: 'macos_version', title: 'macOS', hint: 'macOS端版本号及下载地址', download: 'macos_download_url' },
        { name: 'android_version', title: 'Android', hint: 'Android端版本号及下载地址', download: 'android_download_url' },
    ],
}
