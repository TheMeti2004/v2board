export function hasSession() {
  try { return !!localStorage.getItem('authorization') } catch { return false }
}

export function destination(value?: string | null) {
  const route = value?.replace(/^\//, '').replace(/\/(?=\?|$)/, '') ?? ''
  if (/^knowledge\?id=[1-9]\d{0,9}$/.test(route)) return '/' + route
  if (/^plan\/[1-9]\d{0,9}\?period=onetime_price$/.test(route)) return '/' + route
  if (/^(dashboard|node|traffic|profile)\?[\w.%-]+=[\w.%-]+(?:&[\w.%-]+=[\w.%-]+)*$/.test(route)) {
    const query = new URLSearchParams(route.split('?')[1])
    if ([...query.keys()].every(key => ['page','tab','sort','from'].includes(key))) return '/' + route
  }
  return /^(dashboard|node|traffic|profile|invite|knowledge|(?:plan|ticket)(?:\/[1-9]\d{0,9})?|order(?:\/[\w-]+)?)$/.test(route)
    ? '/' + route : '/dashboard'
}

export function goAfterLogin(value?: string | null) {
  location.replace('#' + destination(value))
}

export function startSession(data: unknown, redirect?: string | null) {
  if (!data || typeof data !== 'object' || !('auth_data' in data) ||
      typeof data.auth_data !== 'string' || !data.auth_data.trim()) throw Error('Invalid session')
  localStorage.setItem('authorization', data.auth_data)
  goAfterLogin(redirect)
}

export function loginTarget(redirect?: string | null) {
  return '#/login' + (redirect ? '?redirect=' + encodeURIComponent(destination(redirect).slice(1)) : '')
}

export function clearPendingActions() {
  sessionStorage.removeItem('v2board:profile:pending-deposit')
  sessionStorage.removeItem('v2board:plan:pending-order')
  sessionStorage.removeItem('v2board:order:pending-checkout')
  sessionStorage.removeItem('v2board:invite:pending')
}

export function signOut(redirect?: string | null) {
  localStorage.removeItem('authorization')
  clearPendingActions()
  const target = loginTarget(redirect)
  window.dispatchEvent(new CustomEvent('user:logout', {detail:target}))
  if (location.hash !== target) location.replace(target)
}
