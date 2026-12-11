import { useEffect, useMemo, useState } from 'react'
import { CONDITIONS, RUN_DEFAULTS, RUN_LIMITS } from '../bench/shared.mjs'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { useI18n } from '@/i18n/context'
import { LANG_NAMES, type Lang } from '@/i18n/strings'
import { api, errorText } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { Catalog } from '@/types'

const ESTIMATE_DIGITS = 2
const BUDGET_STEP = 0.1
const SuiteMode = { File: 'file', Json: 'json' } as const

export function NewRun() {
  const { t, lang, fmt } = useI18n()
  const [cat, setCat] = useState<Catalog | null>(null)
  const [skill, setSkill] = useState('')
  const [suiteMode, setSuiteMode] = useState<string>(SuiteMode.File)
  const [suite, setSuite] = useState('')
  const [suiteJson, setSuiteJson] = useState('')
  const [picked, setPicked] = useState<Record<string, string>>({ claude: '' }) // agent id -> model ('' = default)
  const [customCommand, setCustomCommand] = useState('')
  const [trials, setTrials] = useState<number>(RUN_DEFAULTS.trials)
  const [budgetUsd, setBudgetUsd] = useState<number>(RUN_DEFAULTS.budgetUsd)
  const [parallel, setParallel] = useState<number>(RUN_DEFAULTS.parallel)
  const [judge, setJudge] = useState(true)
  const [reportLang, setReportLang] = useState<Lang>(lang)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api<Catalog>('GET', '/api/catalog').then((c) => {
      setCat(c)
      setSkill((s) => s || (c.skills[0]?.path ?? ''))
      setSuite((s) => s || (c.suites[0]?.path ?? ''))
    }, (e) => setError(errorText(e, t)))
  }, [t])

  // Pasted JSON may be a whole suite or just its cases array.
  const parsed = useMemo(() => {
    if (suiteMode !== SuiteMode.Json || !suiteJson.trim()) return null
    try { const j = JSON.parse(suiteJson); return Array.isArray(j) ? { cases: j } : j } catch (e) { return { error: String(e) } }
  }, [suiteMode, suiteJson])
  const cases = suiteMode === SuiteMode.Json ? (Array.isArray(parsed?.cases) ? parsed.cases.length : null) : (cat?.suites.find((s) => s.path === suite)?.cases ?? null)
  const targets = Object.entries(picked).map(([a, m]) => (m.trim() ? `${a}:${m.trim()}` : a))
  const sessions = cases == null ? null : cases * trials * targets.length * CONDITIONS.length
  // One judge session per with/without pair.
  const maxCost = sessions == null ? null : sessions * budgetUsd + (judge ? (sessions / CONDITIONS.length) * RUN_DEFAULTS.judgeBudgetUsd : 0)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      if (parsed?.error) throw new Error(t('json_invalid', { e: parsed.error }))
      const body = await api<{ id: string }>('POST', '/api/runs', {
        skill, targets, trials, budgetUsd, parallel, judge, lang: reportLang,
        customCommand: picked.custom != null ? customCommand : undefined,
        ...(suiteMode === SuiteMode.Json ? { cases: parsed?.cases } : { suite }),
      })
      location.hash = `#/runs/${encodeURIComponent(body.id)}`
    } catch (err) { setError(errorText(err, t)) } finally { setBusy(false) }
  }

  const toggle = (id: string, on: boolean) => setPicked((p) => { const n = { ...p }; if (on) n[id] = ''; else delete n[id]; return n })

  return (
    <form onSubmit={submit} className="mx-auto max-w-3xl space-y-6">
      <div>
        <a href="#/" className="text-sm text-muted-foreground hover:text-foreground">{t('back_runs')}</a>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">{t('new_title')}</h1>
        <p className="mt-2 text-muted-foreground">{t('new_lead')}</p>
      </div>

      <Card>
        <CardHeader><CardTitle>{t('sec_skill')}</CardTitle><CardDescription>{t('sec_skill_desc')}</CardDescription></CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="skill">{t('skill_label')}</Label>
            <Input id="skill" list="skills" required value={skill} onChange={(e) => setSkill(e.target.value)} className="font-mono text-xs" />
            <datalist id="skills">{cat?.skills.map((s) => <option key={s.path} value={s.path}>{s.name}</option>)}</datalist>
          </div>
          <Tabs value={suiteMode} onValueChange={(v) => setSuiteMode(String(v))}>
            <TabsList><TabsTrigger value={SuiteMode.File}>{t('tab_file')}</TabsTrigger><TabsTrigger value={SuiteMode.Json}>{t('tab_json')}</TabsTrigger></TabsList>
            <TabsContent value={SuiteMode.File} className="mt-3 space-y-2">
              <Label htmlFor="suite">{t('suite_label')}</Label>
              <Input id="suite" list="suites" required={suiteMode === SuiteMode.File} value={suite} onChange={(e) => setSuite(e.target.value)} className="font-mono text-xs" />
              <datalist id="suites">{cat?.suites.map((s) => <option key={s.path} value={s.path}>{`${s.name} · ${s.cases}`}</option>)}</datalist>
            </TabsContent>
            <TabsContent value={SuiteMode.Json} className="mt-3 space-y-2">
              <Label htmlFor="suite-json">{t('json_label')}</Label>
              <Textarea id="suite-json" rows={10} required={suiteMode === SuiteMode.Json} value={suiteJson} onChange={(e) => setSuiteJson(e.target.value)} className="font-mono text-xs"
                placeholder={'[\n  { "id": "case-1", "prompt": "…", "assert": [{ "type": "contains", "value": "…" }], "rubric": "…" }\n]'} />
              {parsed?.error && <p className="text-xs text-bad">{t('json_invalid', { e: parsed.error })}</p>}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{t('sec_agents')}</CardTitle><CardDescription>{t('sec_agents_desc')}</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          {cat?.agents.map((a) => (
            <div key={a.id} className="grid grid-cols-[auto_1fr_1.2fr] items-center gap-3">
              <Checkbox id={`agent-${a.id}`} checked={picked[a.id] != null} disabled={!a.available} onCheckedChange={(on) => toggle(a.id, on)} />
              <Label htmlFor={`agent-${a.id}`} className="flex flex-wrap items-center gap-2">
                {a.label}
                {a.bin && <span className="font-mono text-xs text-muted-foreground">{a.bin}</span>}
                {!a.available && <Badge variant="outline">{t('not_installed')}</Badge>}
                {!a.nativeSkills && <Badge variant="outline">{t('via_agents_md')}</Badge>}
              </Label>
              <Input aria-label={t('model_for', { agent: a.label })} placeholder={t('model_default')} disabled={picked[a.id] == null} value={picked[a.id] ?? ''}
                onChange={(e) => setPicked((p) => ({ ...p, [a.id]: e.target.value }))} className="font-mono text-xs" />
            </div>
          ))}
          {picked.custom != null && (
            <div className="space-y-2 pt-2">
              <Label htmlFor="custom">{t('custom_label')}</Label>
              <Input id="custom" required value={customCommand} onChange={(e) => setCustomCommand(e.target.value)} className="font-mono text-xs" placeholder={'my-agent run --yes "$BENCH_PROMPT"'} />
              <p className="text-xs text-muted-foreground">{t('custom_help')}</p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{t('sec_config')}</CardTitle></CardHeader>
        <CardContent className="grid gap-5 sm:grid-cols-3">
          <Field id="trials" label={t('trials_label')} value={trials} {...RUN_LIMITS.trials} step={1} set={setTrials} />
          <Field id="budget" label={t('budget_label')} value={budgetUsd} {...RUN_LIMITS.budgetUsd} step={BUDGET_STEP} set={setBudgetUsd} />
          <Field id="parallel" label={t('parallel_label')} value={parallel} {...RUN_LIMITS.parallel} step={1} set={setParallel} />
          <div className="space-y-2 sm:col-span-3">
            <Label id="report-lang">{t('report_lang')}</Label>
            <div role="group" aria-labelledby="report-lang" className="flex w-fit rounded-lg border p-0.5">
              {(Object.keys(LANG_NAMES) as Lang[]).map((l) => (
                <button key={l} type="button" aria-pressed={reportLang === l} onClick={() => setReportLang(l)}
                  className={cn('rounded-md px-3 py-1 text-sm', reportLang === l ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:text-foreground')}>{LANG_NAMES[l]}</button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-3 sm:col-span-3">
            <Switch id="judge" checked={judge} onCheckedChange={setJudge} />
            <Label htmlFor="judge">{t('judge_label', { cost: fmt.usd(RUN_DEFAULTS.judgeBudgetUsd, ESTIMATE_DIGITS) })}</Label>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={busy || !targets.length}>{busy ? t('starting') : t('nav_new')}</Button>
        <span className="text-sm text-muted-foreground">
          {sessions == null ? t('estimate_none') : t('estimate', { n: sessions, cost: fmt.usd(maxCost, ESTIMATE_DIGITS) })}
        </span>
      </div>
      {error && <p className="rounded-md border border-bad/40 p-3 text-sm text-bad">{error}</p>}
    </form>
  )
}

function Field({ id, label, value, set, ...rest }: { id: string; label: string; value: number; set: (n: number) => void; min: number; max: number; step: number }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="number" required value={value} onChange={(e) => set(Number(e.target.value))} className="font-mono" {...rest} />
    </div>
  )
}
