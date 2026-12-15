const messages = {
    'en-US': {
        menu: 'Admin menu',
        managePlans: 'Open the previous version',
        retry: 'Try again',
        refresh: 'Refresh list',
        moveUp: 'Move up',
        moveDown: 'Move down',
        deleteTitle: 'Delete plan?',
        deleteWarning: 'This will permanently delete the following plan.',
        subscribersTitle: 'Update existing subscribers?',
        subscribersWarning: 'This will replace the permission group, traffic allowance, device limit and speed limit for every subscriber on this plan.',
        apply: 'Apply changes',
    },
    'fa-IR': {
        menu: 'منوی مدیریت',
        managePlans: 'رفتن به نسخهٔ قبلی',
        retry: 'تلاش دوباره',
        refresh: 'بازخوانی فهرست',
        moveUp: 'انتقال به بالا',
        moveDown: 'انتقال به پایین',
        deleteTitle: 'پلن حذف شود؟',
        deleteWarning: 'این پلن برای همیشه حذف می‌شود.',
        subscribersTitle: 'تغییرات روی مشترکان فعلی اعمال شود؟',
        subscribersWarning: 'گروه دسترسی، حجم ترافیک، محدودیت دستگاه و محدودیت سرعت همهٔ مشترکان این پلن با مقادیر فرم جایگزین می‌شوند.',
        apply: 'اعمال تغییرات',
    },
    'zh-CN': {
        menu: '管理菜单',
        managePlans: '切换到旧版',
        retry: '重试',
        refresh: '刷新列表',
        moveUp: '上移',
        moveDown: '下移',
        deleteTitle: '删除订阅？',
        deleteWarning: '以下订阅将被永久删除。',
        subscribersTitle: '更新现有订阅用户？',
        subscribersWarning: '此操作将替换该套餐下所有用户的权限组、流量、设备数限制和限速。',
        apply: '应用更改',
    },
}

export function previewLabels() {
    return messages[window.adminI18n.locale]
}
