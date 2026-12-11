import { useEffect, useState } from 'react'
import { currentLocale } from '@/i18n'

export const pct = (x: number | null | undefined) => (x == null ? '—' : `${(x * 100).toFixed(0)}%`)
export const num = (x: number | null | undefined, d = 0) => (x == null ? '—' : x.toLocaleString(currentLocale(), { maximumFractionDigits: d, minimumFractionDigits: d }))
export const usd = (x: number | null | undefined) => (x == null ? '—' : `$${x.toFixed(3)}`)
export const bytes = (n: number | null | undefined) => (n == null ? '—' : n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : n < 1073741824 ? `${(n / 1048576).toFixed(1)} MB` : `${(n / 1073741824).toFixed(2)} GB`)
export const secs = (ms: number | null | undefined) => (ms == null ? '—' : `${(ms / 1000).toFixed(1)}s`)
export const pts = (x: number | null | undefined) => (x == null ? '—' : `${x > 0 ? '+' : ''}${(x * 100).toFixed(0)} pp`)

/** GETs a JSON endpoint, re-fetching every few seconds while `live` says the data can still change; `reload` fetches now. */
export function usePoll<T>(url: string, live: (data: T) => boolean) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let stop = false
    let timer: ReturnType<typeof setTimeout>
    const load = async () => {
      try {
        const res = await fetch(url)
        if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
        const json = (await res.json()) as T
        if (stop) return
        setData(json); setError(null)
        if (live(json)) timer = setTimeout(load, 4000)
      } catch (e) {
        if (!stop) { setError(String(e)); timer = setTimeout(load, 8000) }
      }
    }
    load()
    return () => { stop = true; clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, tick])
  return { data, error, reload: () => setTick((n) => n + 1) }
}
