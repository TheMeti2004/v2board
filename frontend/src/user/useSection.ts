import { useEffect, useState } from 'react'
import { get } from './api'

// Keep the cards independent. Retrying a failed read must never repeat an action.
export function useSection<T>(path: string, parse: (value: unknown) => T) {
  const [data, setData] = useState<T>()
  const [failed, setFailed] = useState(false)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    queueMicrotask(async () => {
      if (signal.aborted) return
      try {
        const result = await get<unknown>(path, signal)
        if (!signal.aborted) setData(parse(result))
      } catch {
        if (!signal.aborted) setFailed(true)
      }
    })
    return () => controller.abort()
  }, [path, parse, version])
  function reload() {
    setData(undefined)
    setFailed(false)
    setVersion(previous => previous + 1)
  }
  return { data, failed, reload }
}
