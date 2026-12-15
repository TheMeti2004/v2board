// Only translated labels and recognized server errors may reach the UI.
const messages = {
    invalidNumber: ['Enter a whole number from 0 to 2147483647.', 'عدد صحیح بین ۰ تا ۲۱۴۷۴۸۳۶۴۷ وارد کنید.', '请输入 0 到 2147483647 之间的整数。'],
    invalidPrice: ['Enter a price from 0 to 21474836.47.', 'قیمتی بین ۰ تا ۲۱۴۷۴۸۳۶٫۴۷ وارد کنید.', '请输入 0 到 21474836.47 之间的价格。'],
    reset: ['Choose a valid reset schedule.', 'زمان بازنشانی معتبر انتخاب کنید.', '请选择有效的重置周期。'],
    longName: ['Use at most 255 characters.', 'حداکثر ۲۵۵ نویسه وارد کنید.', '最多输入 255 个字符。'],
    groupExists: ['A group with this name already exists.', 'گروهی با این نام وجود دارد.', '该权限组名称已存在。'],
    invalid: ['Check the form values and try again.', 'مقدار فیلدها را بررسی کنید و دوباره تلاش کنید.', '请检查表单内容后重试。'],
    unsaved: ['Leave without saving these changes?', 'بدون ذخیرهٔ تغییرات خارج شوید؟', '放弃未保存的更改并离开？'],
    reload: ['Saved. Refresh the list before continuing.', 'ذخیره شد. پیش از ادامه فهرست را دوباره بخوانید.', '已保存，请刷新列表后继续。'],
    unknown: ['The result is uncertain. Check the refreshed list before trying again.', 'نتیجه مشخص نیست. پیش از تلاش دوباره، فهرست به‌روز را بررسی کنید.', '操作结果不确定。重试前请先查看刷新后的列表。'],
    stale: ['The list could not be refreshed. Refresh before making more changes.', 'فهرست به‌روز نشد. پیش از تغییر بعدی، دوباره فهرست را دریافت کنید.', '无法刷新列表。请刷新后再进行更改。'],
    ambiguous: ['Check the group list and select the new group.', 'فهرست گروه‌ها را بررسی و گروه جدید را انتخاب کنید.', '请检查权限组列表并选择新建的组。'],
    found: ['A matching new plan is already in the list. Review it before adding another.', 'پلنی با همین مشخصات در فهرست ظاهر شد. پیش از ساخت دوباره آن را بررسی کنید.', '列表中已有匹配的新订阅，请先检查再添加。'],
    gone: ['This plan is no longer in the list.', 'این پلن دیگر در فهرست نیست.', '列表中已没有此订阅。'],
} as const

export function message(key: keyof typeof messages) {
    const {locale} = window.adminI18n
    return messages[key][locale === 'fa-IR' ? 1 : locale === 'zh-CN' ? 2 : 0]
}

const known = new Set([
    '该订阅下存在订单无法删除', '该订阅下存在用户无法删除', '该订阅不存在', '该订阅ID不存在',
    '保存失败', '创建失败', '组名不能为空', '套餐名称不能为空', '权限组不能为空', '流量不能为空',
])

export function failure(status: number, detail: string) {
    if (known.has(detail)) return window.adminI18n.t(detail)
    return status === 422 ? message('invalid') : window.adminI18n.t('请求失败')
}
