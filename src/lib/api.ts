import { ErrorCode } from '../../bench/shared.mjs'
import type { I18n } from '@/i18n/context'
import { isKey } from '@/i18n/strings'

type Issue = { path: string; message: string; code?: string }
type ErrorBody = { error?: string; code?: string; params?: Record<string, string>; issues?: Issue[] }

export class ApiError extends Error {
  readonly body: ErrorBody
  constructor(body: ErrorBody, res: Response) {
    super(body.error ?? `${res.status} ${res.statusText}`)
    this.body = body
  }
}

/** Calls the dashboard API in the page's language (zod's messages follow it) and throws ApiError on failure. */
export async function api<T = Record<string, never>>(method: 'GET' | 'POST' | 'DELETE', url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { 'accept-language': document.documentElement.lang, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(json, res)
  return json as T
}

/** The message to show for a failed call: validation errors translated by their code, anything else as it is. */
export function errorText(e: unknown, t: I18n['t']): string {
  if (!(e instanceof ApiError)) return e instanceof Error ? e.message : String(e)
  const { code, params, issues } = e.body
  const translate = (c: string | undefined, fallback: string, vars?: Record<string, string>) => {
    const key = `err_${c}`
    return c && isKey(key) ? t(key, vars) : fallback
  }
  if (code === ErrorCode.InvalidInput && issues) {
    const details = issues.map((i) => `${i.path ? `${i.path}: ` : ''}${translate(i.code, i.message)}`).join('; ')
    return t('err_invalid_input', { details })
  }
  return translate(code, e.message, params)
}
