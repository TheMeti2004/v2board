const messages = {
    'en-US': {
        menu: 'Admin menu',
        readOnly: 'Read only',
        managePlans: 'Open full plan management',
        retry: 'Try again',
    },
    'fa-IR': {
        menu: 'منوی مدیریت',
        readOnly: 'فقط خواندنی',
        managePlans: 'رفتن به مدیریت کامل پلن‌ها',
        retry: 'تلاش دوباره',
    },
    'zh-CN': {
        menu: '管理菜单',
        readOnly: '只读',
        managePlans: '打开完整订阅管理',
        retry: '重试',
    },
}

export function previewLabels() {
    return messages[window.adminI18n.locale]
}
