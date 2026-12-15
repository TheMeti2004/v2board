import { useEffect, useRef, useState } from 'react'
import { get, post, userError } from '../api'
import { t } from '../i18n'

type GuestConfig = {
  is_register_closed: 0 | 1
  is_email_verify: 0 | 1
  is_invite_force: 0 | 1
  is_recaptcha: 0 | 1
  email_whitelist_suffix: string[] | 0
  recaptcha_site_key: string | null
  tos_url: string | null
}

export function useGuest() {
  const [config, setConfig] = useState<GuestConfig>()
  const [error, setError] = useState('')
  useEffect(() => {
    const request = new AbortController()
    const { signal } = request
    get<GuestConfig>('guest/comm/config', signal).then(result => {
      if (!result || ![0,1].includes(result.is_recaptcha)) throw Error('Invalid settings')
      if (!signal.aborted) setConfig(result)
    }).catch(reason => { if (!signal.aborted) setError(userError(reason)) })
    return () => request.abort()
  }, [])
  return {config, error}
}

type Widget = {
  render(element: HTMLElement, options: {sitekey:string; callback:(token:string) => void;
    'expired-callback':()=>void; 'error-callback':()=>void; size:'normal' | 'compact'}): number
  reset(id:number):void
  ready(callback:()=>void):void
}

let library: Promise<Widget> | undefined
function loadCaptcha() {
  const widget = () => (window as Window & {grecaptcha?:Widget}).grecaptcha
  if (!library) library = new Promise<Widget>((resolve, reject) => {
    function ready() {
      const current = widget()
      if (current?.ready) current.ready(() => resolve(current))
      else reject(Error('Unavailable captcha'))
    }
    if (widget()) return ready()
    const script = document.createElement('script')
    script.src = 'https://www.google.com/recaptcha/api.js?render=explicit'
    script.async = true
    script.onload = ready
    script.onerror = reject
    document.head.appendChild(script)
  }).catch(reason => { library = undefined; throw reason })
  return library
}

export function Captcha({siteKey, onChange}: {siteKey:string; onChange:(value:string)=>void}) {
  const host = useRef<HTMLDivElement>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    const element = host.current!
    let active = true
    let reset: (() => void) | undefined
    const fail = () => { if (active) { onChange(''); setError(true) } }
    loadCaptcha().then(widget => {
      if (!active) return
      const id = widget.render(element, {
        sitekey:siteKey, size:element.clientWidth < 304 ? 'compact' : 'normal',
        callback:token => { if (active) { setError(false); onChange(token) } },
        'expired-callback':() => { if (active) onChange('') }, 'error-callback':fail,
      })
      reset = () => widget.reset(id)
    }).catch(fail)
    return () => { active = false; reset?.() }
  }, [siteKey,onChange])
  return <div className="form-group">
    <div ref={host} />
    {error && <div role="alert" className="text-danger">{t('error')}</div>}
  </div>
}

type SendProps = {
  email:string; captcha?:string; disabled:boolean; isforget?:0 | 1
  onError:(message:string)=>void; onSent?:()=>void
}
export function SendCode({email,captcha,disabled,isforget = 0,onError,onSent}: SendProps) {
  const pending = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  const [remaining, setRemaining] = useState(0)
  useEffect(() => () => pending.current?.abort(), [])
  const counting = remaining > 0
  useEffect(() => {
    if (!counting) return
    const timer = window.setInterval(() => setRemaining(previous => Math.max(0,previous-1)),1000)
    return () => window.clearInterval(timer)
  }, [counting])

  async function send() {
    if (pending.current || counting || disabled) return
    if (!email.trim()) return onError(t('required'))
    const request = new AbortController()
    pending.current = request
    setBusy(true)
    try {
      const sent = await post<boolean>('passport/comm/sendEmailVerify', {
        email:email.trim(), isforget, recaptcha_data:captcha,
      }, request.signal)
      if (!sent) throw Error('Code not sent')
      if (!request.signal.aborted) { setRemaining(60); onSent?.() }
    } catch (reason) {
      if (!request.signal.aborted) onError(userError(reason))
    } finally {
      pending.current = null
      if (!request.signal.aborted) setBusy(false)
    }
  }
  return <button type="button" className={'btn btn-block btn-primary px-1' + (isforget ? '' : ' font-w400')} data-testid="send-code"
    disabled={disabled || counting || busy} onClick={send}>{remaining || (busy ? '…' : t('发送'))}</button>
}
