export function hasSession() {
  return !!localStorage.getItem('authorization')
}

export function destination(value?: string | null) {
  const route = value?.replace(/^\//, '').replace(/\/(?=\?|$)/, '') ?? ''
  if (/^(dashboard|node|traffic|profile)\?[\w.%-]+=[\w.%-]+(?:&[\w.%-]+=[\w.%-]+)*$/.test(route)) {
    const query = new URLSearchParams(route.split('?')[1])
    if ([...query.keys()].every(key => ['page','tab','sort','from'].includes(key))) return '/' + route
  }
  return /^(dashboard|node|traffic|profile|invite|knowledge|(?:order|plan|ticket)(?:\/[\w-]+)?)$/.test(route)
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

export function signOut(redirect?: string | null) {
  localStorage.removeItem('authorization')
  sessionStorage.removeItem('v2board:profile:pending-deposit')
  const target = loginTarget(redirect)
  window.dispatchEvent(new CustomEvent('user:logout', {detail:target}))
  if (location.hash !== target) location.replace(target)
}
