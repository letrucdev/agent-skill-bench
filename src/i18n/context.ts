import { createContext, useContext } from 'react'
import type { formatters } from '../../bench/shared.mjs'
import type { Key, Lang } from './strings'

export type Vars = Record<string, string | number>
export type I18n = {
  lang: Lang
  setLang: (l: Lang) => void
  t: (k: Key, vars?: Vars) => string
  /** Number formatters in the UI language's locale. */
  fmt: ReturnType<typeof formatters>
}

export const I18nContext = createContext<I18n | null>(null)

export function useI18n() {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n outside I18nProvider')
  return ctx
}
