import { useCallback, useEffect, useRef, useState } from 'react'
import { get, post, postEnvelope } from '../../api'
import { t } from '../../i18n'
import { useSection } from '../../useSection'
import { readPriceConfig } from '../Plans/model'
import { label } from './labels'
import { checkoutUrl, handlingFee, paymentRefused, readMethods, readOrder, readStatus, type PaymentMethod } from './model'
import { useStripeCard } from './stripe'

const pendingKey = 'v2board:order:pending-checkout'
const checkInterval = 3000
type Payment = 'idle' | 'waiting' | 'unknown'
type Action = 'cancel' | 'checkout'

export function useOrder(tradeNo: string) {
  const query = '?trade_no=' + encodeURIComponent(tradeNo)
  const parse = useCallback((value: unknown) => readOrder(value, tradeNo), [tradeNo])
  const detail = useSection('user/order/detail' + query, parse)
  const config = useSection('user/comm/config', readPriceConfig)
  const order = detail.data
  const status = order?.status
  const payable = order?.status === 0 && order.amount > 0
  const [methods, setMethods] = useState<PaymentMethod[] | null>()
  const [selected, setSelected] = useState<number>()
  const [payment, setPayment] = useState<Payment>(() =>
    sessionStorage.getItem(pendingKey) === tradeNo ? 'unknown' : 'idle')
  const [notice, setNotice] = useState('')
  const [checkFailed, setCheckFailed] = useState(false)
  const [busy, setBusy] = useState<Action>()
  const [overlay, setOverlay] = useState<'cancel' | 'qr'>()
  const [qr, setQr] = useState('')
  const request = useRef<AbortController | null>(null)

  const locked = payment !== 'idle'
  const methodId = selected ?? (locked ? order?.paymentId : undefined)
  const method = payable ? methods?.find(item => item.id === methodId) : undefined
  // A retry can select a different method from the last saved invoice.
  const storedFee = status !== 0 || (locked && order?.paymentId != null && order.paymentId === methodId)
  const fee = storedFee ? order?.handling ?? 0 : handlingFee(order?.amount ?? 0, method)
  const showCard = !!method?.stripe && !locked && !!config.data
  const card = useStripeCard(showCard ? method?.id : undefined)
  const disabled = !!busy || locked || checkFailed || (payable && !method) || (showCard && !card.tokenize)

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (!payable || methods !== undefined) return
    const controller = new AbortController()
    const { signal } = controller
    get('user/order/getPaymentMethod', signal).then(value => {
      if (signal.aborted) return
      const list = readMethods(value)
      setMethods(list)
      // Selecting Stripe loads a third-party script, so never select it implicitly.
      if (list[0] && !list[0].stripe && !locked) setSelected(list[0].id)
    }).catch(() => { if (!signal.aborted) setMethods(null) })
    return () => controller.abort()
  }, [payable, methods, locked])

  useEffect(() => {
    if (status === undefined || busy) return
    if (status !== 0) {
      if (sessionStorage.getItem(pendingKey) === tradeNo) sessionStorage.removeItem(pendingKey)
      setQr('')
      setOverlay(undefined)
    }
    if (status >= 2 || checkFailed) return
    const controller = new AbortController()
    const { signal } = controller
    let timer = window.setTimeout(check, checkInterval)
    async function check() {
      try {
        const next = readStatus(await get('user/order/check' + query, signal))
        if (signal.aborted || request.current) return
        if (next !== status) {
          setOverlay(undefined)
          detail.reload()
          return
        }
        timer = window.setTimeout(check, checkInterval)
      } catch {
        if (!signal.aborted && !request.current) {
          setOverlay(undefined)
          setCheckFailed(true)
        }
      }
    }
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [tradeNo, query, status, busy, checkFailed])

  function refresh() {
    if (request.current) return
    setCheckFailed(false)
    setOverlay(undefined)
    if (config.failed) config.reload()
    detail.reload()
  }

  async function submit(action: Action) {
    if (request.current || !order || status !== 0 || !config.data ||
        (action === 'checkout' ? disabled || overlay : overlay !== 'cancel')) return
    const controller = new AbortController()
    const { signal } = controller
    request.current = controller
    setBusy(action)
    setNotice('')
    let sent = false
    try {
      if (action === 'cancel') {
        const canceled = await post('user/order/cancel', { trade_no: tradeNo }, signal)
        if (signal.aborted) return
        if (canceled !== true) throw Error('Unconfirmed cancellation')
        setOverlay(undefined)
        detail.reload()
        return
      }
      const token = method?.stripe ? await card.tokenize?.() : undefined
      if (signal.aborted) return
      if (method?.stripe && !token) throw Error('Invalid card')
      // Persist only the identifier. A return, reload or dropped response can
      // resume status reads, never the checkout POST or the card token.
      sessionStorage.setItem(pendingKey, tradeNo)
      sent = true
      const preview = new URLSearchParams(location.search).get('ui') === 'preview'
      const { type, data } = await postEnvelope<{ type: unknown, data: unknown }>('user/order/checkout' + (preview ? '?ui=preview' : ''), {
        trade_no: tradeNo, ...(method && { method: method.id }), ...(token && { token }),
      }, signal)
      if (signal.aborted) return
      if (type === 2 && data === false) {
        sessionStorage.removeItem(pendingKey)
        setNotice(label('failed'))
        detail.reload()
        return
      }
      setPayment('waiting')
      if ((type === -1 || type === 2) && data === true) {
        detail.reload()
      } else if (type === 0 && typeof data === 'string' && data.trim() &&
          !/^\s*(javascript|data|file):/i.test(data) && new TextEncoder().encode(data).length <= 2950) {
        setQr(data)
        setOverlay('qr')
      } else if (type === 1) {
        const target = checkoutUrl(data)
        if (!target) throw Error('Invalid payment URL')
        location.assign(target)
      } else {
        throw Error('Unknown payment response')
      }
    } catch (error) {
      if (signal.aborted) return
      setOverlay(undefined)
      if (action === 'cancel') {
        setNotice(t('unknown'))
      } else if (!sent) {
        setNotice(method?.stripe ? t('请检查信用卡支付信息') : t('error'))
        return
      } else if (paymentRefused(error)) {
        sessionStorage.removeItem(pendingKey)
        setNotice(label('failed'))
      } else {
        setPayment('unknown')
      }
      detail.reload()
    } finally {
      request.current = null
      if (!signal.aborted) setBusy(undefined)
    }
  }

  return {
    order, config: config.data, failed: config.failed || detail.failed, refresh, submit,
    method, methods, retryMethods: () => setMethods(undefined), showCard, card,
    select(id: number) { setSelected(id); setNotice('') },
    payment, fee, payable, locked, disabled, busy, notice, checkFailed, qr, overlay, setOverlay,
  }
}
