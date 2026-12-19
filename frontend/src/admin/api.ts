import { envelope, HttpError, send } from '../shared/http'
import { russian } from './locales/ru-RU'

export function tr(en: string, fa: string, zh: string) {
    if (window.adminI18n.locale === 'ru-RU') return russian[en] ?? en
    return window.adminI18n.locale === 'zh-CN' ? zh : window.adminI18n.rtl ? fa : en
}

// Laravel expects arrays as filter[0][key], not JSON strings in GET parameters.
export function queryString(params: object) {
    const query = new URLSearchParams()
    function add(key: string, value: unknown) {
        if (value == null || value === '') return
        if (typeof value === 'object') {
            for (const [part, child] of Object.entries(value)) add(key + '[' + part + ']', child)
        } else {
            query.append(key, String(value))
        }
    }
    for (const [key, value] of Object.entries(params)) add(key, value)
    const result = query.toString()
    return result ? '?' + result : ''
}

async function adminRequest(path: string, signal?: AbortSignal, body?: object) {
    const session = localStorage.getItem('authorization')
    try {
        const response = await send(window.settings.secure_path + '/' + path, signal, body, session)
        if (localStorage.getItem('authorization') !== session) throw new DOMException('Session changed', 'AbortError')
        return response
    } catch (error) {
        if (!signal?.aborted && error instanceof HttpError && [401,403].includes(error.status) &&
            session === localStorage.getItem('authorization')) {
            window.dispatchEvent(new Event('admin:session-ended'))
        }
        throw error
    }
}

export async function adminGet<T>(path: string, params: object = {}, signal?: AbortSignal): Promise<T> {
    return (await envelope(await adminRequest(path + queryString(params), signal))).data as T
}

export async function adminPost<T>(path: string, body: object, signal?: AbortSignal): Promise<T> {
    return (await envelope(await adminRequest(path, signal, body))).data as T
}

export async function adminList<T>(path: string, params: object, signal?: AbortSignal) {
    const payload = await envelope(await adminRequest(path + queryString(params), signal))
    if (!Array.isArray(payload.data) || !('total' in payload) || !Number.isSafeInteger(payload.total) ||
        Number(payload.total) < payload.data.length) throw new HttpError(502)
    return { data: payload.data as T[], total: Number(payload.total) }
}

export async function testAdminEmail(signal: AbortSignal): Promise<boolean> {
    const payload = await envelope(await adminRequest('config/testSendMail', signal, {}))
    const log = 'log' in payload ? payload.log : null
    return payload.data === true && !(log && typeof log === 'object' && 'error' in log && log.error)
}

export async function adminDownload(path: string, body: object, filename: string, signal: AbortSignal) {
    const owner = localStorage.getItem('authorization')
    const response = await adminRequest(path, signal, body)
    const file = await response.blob()
    if (signal.aborted || owner !== localStorage.getItem('authorization')) throw new DOMException('Session changed', 'AbortError')
    if (!file.size) throw new HttpError(502)
    const href = URL.createObjectURL(file)
    const anchor = document.createElement('a')
    anchor.href = href
    anchor.download = filename
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(href), 1000)
}

export async function checkAdmin(signal: AbortSignal, token: string) {
    const { data } = await envelope(await send('user/checkLogin', signal, undefined, token))
    return Boolean(data && typeof data === 'object' && 'is_login' in data && data.is_login === true &&
        'is_admin' in data && data.is_admin === true)
}

export async function login(email: string, password: string, signal: AbortSignal) {
    const response = await send('passport/auth/login', signal, { email, password }, null)
    await acceptSession(response, signal)
}

export async function exchangeLogin(verify: string, signal: AbortSignal) {
    const response = await send('passport/auth/token2Login' + queryString({ verify }), signal, undefined, null)
    await acceptSession(response, signal)
}

export function continueToAdmin() {
    const destination: unknown = history.state?.adminDestination
    const params = new URLSearchParams(location.hash.split('?')[1])
    const redirect = params.get('redirect')?.replace(/^\//, '')
    for (const key of [...params.keys()]) {
        if (/^(redirect|verify|auth_data|authorization|token|password)$/i.test(key)) params.delete(key)
    }
    const safeRedirect = redirect && /^(?:dashboard|user|plan|order|notice|knowledge|coupon|giftcard|queue|config\/(?:payment|system|theme)|server\/(?:group|manage|route)|ticket(?:\/\d+)?)$/.test(redirect)
    location.replace(typeof destination === 'string' && /^#\/(?!\/|login(?:[/?]|$))/.test(destination)
        ? destination : '#/' + (safeRedirect ? redirect : 'dashboard') + (params.size ? '?' + params : ''))
}

async function acceptSession(response: Response, signal: AbortSignal) {
    const { data } = await envelope(response)
    if (!data || typeof data !== 'object' || !('auth_data' in data) || typeof data.auth_data !== 'string' ||
        !data.auth_data || !await checkAdmin(signal, data.auth_data)) throw new HttpError(403)
    signal.throwIfAborted()
    localStorage.setItem('authorization', data.auth_data)
    continueToAdmin()
}
