import { useEffect, useMemo, useState } from 'react'
import { DEFAULT_LANG, formatters } from '../../bench/shared.mjs'
import { I18nContext, type I18n } from './context'
import { DICTS, LANG_NAMES, LOCALES, type Lang } from './strings'

const STORAGE_KEY = 'lang'
const LANG_CODE_LENGTH = 2

function initialLang(): Lang {
  const candidates = [new URLSearchParams(location.search).get('lang'), localStorage.getItem(STORAGE_KEY), navigator.language.slice(0, LANG_CODE_LENGTH)]
  return (candidates.find((c) => c && c in LANG_NAMES) as Lang | undefined) ?? DEFAULT_LANG
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState(initialLang)
  useEffect(() => { document.documentElement.lang = lang }, [lang])
  const value = useMemo<I18n>(() => {
    const plural = new Intl.PluralRules(LOCALES[lang])
    return {
      lang,
      setLang: (l) => { localStorage.setItem(STORAGE_KEY, l); setLangState(l) },
      fmt: formatters(LOCALES[lang]),
      t: (k, vars) => {
        const text = DICTS[lang][k]
        const s = typeof text === 'string' ? text : text[plural.select(Number(vars?.n ?? 0))] ?? text.other
        return s.replace(/\{(\w+)\}/g, (_, v: string) => String(vars?.[v] ?? ''))
      },
    }
  }, [lang])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}
