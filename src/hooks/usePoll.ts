import { useEffect, useState } from 'react'
import { api } from '@/lib/api'

const LIVE_INTERVAL_MS = 4000
const RETRY_INTERVAL_MS = 8000

/** GETs a JSON endpoint, re-fetching while `live` says the data can still change; `reload` fetches now. */
export function usePoll<T>(url: string, live: (data: T) => boolean) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let stop = false
    let timer: ReturnType<typeof setTimeout>
    const load = async () => {
      try {
        const json = await api<T>('GET', url)
        if (stop) return
        setData(json); setError(null)
        if (live(json)) timer = setTimeout(load, LIVE_INTERVAL_MS)
      } catch (e) {
        if (!stop) { setError(e); timer = setTimeout(load, RETRY_INTERVAL_MS) }
      }
    }
    load()
    return () => { stop = true; clearTimeout(timer) }
    // `live` is left out: callers pass a new inline function on every render, which would restart polling each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, tick])
  return { data, error, reload: () => setTick((n) => n + 1) }
}
