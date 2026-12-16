import { useEffect, useRef, useState } from 'react'
import { post } from '../../api'

interface CardElement {
  mount(container: HTMLElement): void
  on(event: 'change', listener: (event: { complete: boolean, error?: unknown }) => void): void
  destroy(): void
}

type StripeFactory = (key: string) => {
  elements(): { create(type: 'card'): CardElement }
  createToken(card: CardElement): Promise<{ token?: { id: string } }>
}

let script: Promise<StripeFactory> | undefined

function loadStripe() {
  const host = window as Window & { Stripe?: StripeFactory }
  if (typeof host.Stripe === 'function') return Promise.resolve(host.Stripe)
  script ??= new Promise<StripeFactory>((resolve, reject) => {
    const tag = document.createElement('script')
    function fail() {
      clearTimeout(timeout)
      tag.remove()
      script = undefined
      reject(Error('Stripe unavailable'))
    }
    const timeout = window.setTimeout(fail, 30000)
    tag.src = 'https://js.stripe.com/v3/'
    tag.async = true
    tag.onerror = fail
    tag.onload = () => {
      if (typeof host.Stripe !== 'function') return fail()
      clearTimeout(timeout)
      resolve(host.Stripe)
    }
    document.head.append(tag)
  })
  return script
}

// Only mount Elements after an explicit selection. Card fields stay in Stripe's
// iframe and the single-use token is requested at submit time.
export function useStripeCard(methodId?: number) {
  const container = useRef<HTMLDivElement>(null)
  const tokenize = useRef<() => Promise<string>>(undefined)
  const [version, setVersion] = useState(0)
  const [state, setState] = useState<'loading' | 'failed' | 'empty' | 'invalid' | 'complete'>('loading')

  useEffect(() => {
    setState('loading')
    if (!methodId) return
    const controller = new AbortController()
    const { signal } = controller
    let mounted: CardElement | undefined
    async function prepare() {
      const key = await post<unknown>('user/comm/getStripePublicKey', { id: methodId }, signal)
      if (signal.aborted) return
      if (typeof key !== 'string' || !key.trim()) throw Error('Missing public key')
      const Stripe = await loadStripe()
      if (signal.aborted || !container.current) return
      const client = Stripe(key)
      const card = client.elements().create('card')
      mounted = card
      setState('empty')
      card.on('change', event => {
        if (!signal.aborted) setState(event.error ? 'invalid' : event.complete ? 'complete' : 'empty')
      })
      card.mount(container.current)
      tokenize.current = async () => {
        const { token } = await client.createToken(card)
        if (typeof token?.id !== 'string' || !token.id.trim()) throw Error('Invalid card')
        return token.id
      }
    }
    prepare().catch(() => { if (!signal.aborted) setState('failed') })
    return () => {
      controller.abort()
      tokenize.current = undefined
      mounted?.destroy()
    }
  }, [methodId, version])

  return { container, state, tokenize: state === 'complete' ? tokenize.current : undefined,
    retry: () => setVersion(previous => previous + 1) }
}
