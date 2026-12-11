import { Fragment, useState } from 'react'
import { Square, Trash2 } from 'lucide-react'
import { Condition, CONDITIONS, DIMENSIONS, JUDGE_SCALE, Outcome } from '../bench/shared.mjs'
import { ConfirmButton } from '@/components/ConfirmButton'
import { StatusBadge } from '@/components/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { usePoll } from '@/hooks/usePoll'
import { useI18n, type I18n } from '@/i18n/context'
import type { Key } from '@/i18n/strings'
import { api, errorText } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { Condition as ConditionValue, Dimension, ModelSummary, Outcome as OutcomeValue, Run, Side, Trial } from '@/types'

const dimKey = (d: Dimension) => `dim_${d}` as Key
const conditionBg: Record<ConditionValue, string> = { [Condition.With]: 'bg-with', [Condition.Without]: 'bg-without' }
const OUTCOME_KEY: Record<OutcomeValue, Key> = { [Outcome.Win]: 'o_win', [Outcome.Tie]: 'o_tie', [Outcome.Loss]: 'o_loss' }
const METHOD_ITEMS = 5
const PERCENT = 100
const BUDGET_DIGITS = 2

export function RunView({ id }: { id: string }) {
  const { t, fmt } = useI18n()
  const { data: run, error, reload } = usePoll<Run>(`/api/runs/${encodeURIComponent(id)}`, (r) => !r.status.done)
  if (error != null && !run) return <p className="text-bad">{t('load_error', { what: id, error: errorText(error, t) })}</p>
  if (!run) return <p className="text-muted-foreground">{t('loading')}</p>
  const targets = Object.entries(run.summary ?? {})
  const p = run.status.progress
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <a href="#/" className="text-sm text-muted-foreground hover:text-foreground">{t('back_runs')}</a>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-semibold tracking-tight">{run.skill.name}</h1>
          <StatusBadge status={run.status} />
          <div className="ml-auto flex gap-2">
            {!run.status.done && (
              <ConfirmButton label={<><Square />{t('cancel_run')}</>} title={t('cancel_run_title')} description={t('cancel_run_desc')} confirm={t('cancel_run_confirm')} destructive
                onConfirm={async () => { await api('POST', `/api/runs/${encodeURIComponent(run.id)}/cancel`); reload() }} />
            )}
            <ConfirmButton label={<><Trash2 />{t('delete_run')}</>} title={t('delete_run_title')} description={t('delete_run_desc', { id: run.id })} confirm={t('delete_run_confirm')} destructive
              onConfirm={async () => { await api('DELETE', `/api/runs/${encodeURIComponent(run.id)}`); location.hash = '#/' }} />
          </div>
        </div>
        <p className="max-w-3xl text-muted-foreground">{run.skill.description}</p>
        <p className="font-mono text-xs text-muted-foreground">
          {run.id} · {run.suite.name} · {t('run_meta', { cases: t('n_cases', { n: run.suite.cases.length }), trials: t('n_trials', { n: run.opts.trials }), targets: run.opts.targets.join(', '), budget: fmt.usd(run.opts.budgetUsd, BUDGET_DIGITS) })}{run.opts.judge ? '' : t('no_judge')}
        </p>
        {p && !run.status.done && (
          <div className="h-1 w-full max-w-md overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={t('col_status')} aria-valuenow={p.done} aria-valuemax={p.total}>
            <div className="h-full bg-with transition-all" style={{ width: `${(p.done / p.total) * PERCENT}%` }} />
          </div>
        )}
        {run.status.warnings?.map((w) => <p key={w} className="rounded-md border border-without/50 p-3 text-sm"><b>⚠ {t('warning')}:</b> <span className="font-mono text-xs">{w}</span></p>)}
        {run.status.error && <pre className="overflow-x-auto rounded-md border border-bad/40 p-3 font-mono text-xs text-bad">{run.status.error}</pre>}
      </div>
      {targets.length === 0 && <p className="text-muted-foreground">{t('no_trials')}</p>}
      {targets.length === 1 && <TargetView run={run} target={targets[0][0]} s={targets[0][1]} />}
      {targets.length > 1 && (
        <Tabs defaultValue={targets[0][0]}>
          <TabsList>{targets.map(([k]) => <TabsTrigger key={k} value={k}>{k}</TabsTrigger>)}</TabsList>
          {targets.map(([k, s]) => <TabsContent key={k} value={k} className="mt-6"><TargetView run={run} target={k} s={s} /></TabsContent>)}
        </Tabs>
      )}
      <Methodology />
    </div>
  )
}

function Kpi({ title, value, sub, hint }: { title: string; value: string; sub: React.ReactNode; hint: string }) {
  return (
    <Card size="sm">
      <CardHeader>
        <Tooltip>
          <TooltipTrigger render={<CardDescription className="w-fit cursor-help underline decoration-dotted underline-offset-4" />}>{title}</TooltipTrigger>
          <TooltipContent>{hint}</TooltipContent>
        </Tooltip>
        <div className="font-mono text-2xl font-semibold tracking-tight tabular-nums">{value}</div>
      </CardHeader>
      <CardContent className="text-xs text-muted-foreground">{sub}</CardContent>
    </Card>
  )
}

function Legend() {
  const { t } = useI18n()
  return (
    <div className="flex gap-4 text-xs text-muted-foreground">
      {CONDITIONS.map((c) => <span key={c} className="flex items-center gap-1.5"><span className={cn('size-2.5 rounded-sm', conditionBg[c])} />{t(c)}</span>)}
    </div>
  )
}

function TargetView({ run, target, s }: { run: Run; target: string; s: ModelSummary }) {
  const { t, fmt } = useI18n()
  const ci = s.delta.ci95
  const costDelta = s.with.costUsd != null && s.without.costUsd ? s.with.costUsd / s.without.costUsd - 1 : null
  const significant = !ci || ci[0] > 0 || ci[1] < 0
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi title={t('col_delta')} value={fmt.pts(s.delta.pass1)} hint={t('kpi_delta_hint')}
          sub={<>{t('kpi_delta_sub', { with: fmt.pct(s.with.pass1), without: fmt.pct(s.without.pass1) })}{ci ? ` · ${t('ci95', { lo: fmt.pts(ci[0]), hi: fmt.pts(ci[1]) })}` : ''}{significant ? '' : ` · ${t('not_significant')}`}</>} />
        <Kpi title={t('kpi_win')} value={fmt.pct(s.pairwise.winRate)} hint={t('kpi_win_hint')} sub={t('kpi_win_sub', { win: s.pairwise.win, tie: s.pairwise.tie, loss: s.pairwise.loss })} />
        <Kpi title={t('kpi_trigger')} value={s.with.triggerRate == null ? t('unknown') : fmt.pct(s.with.triggerRate)} hint={t('kpi_trigger_hint')}
          sub={s.with.triggerRate == null ? t('kpi_trigger_none') : t('kpi_trigger_sub', { n: s.with.trials })} />
        <Kpi title={t('kpi_cost')} value={fmt.usd(s.with.costUsd)} hint={t('kpi_cost_hint')}
          sub={<>{t('kpi_cost_sub', { cost: fmt.usd(s.without.costUsd) })}{costDelta != null ? ` · ${fmt.signedPct(costDelta)}` : ''}</>} />
      </div>
      <div className="grid gap-6 lg:grid-cols-5">
        <MetricsTable s={s} />
        <JudgeChart s={s} />
      </div>
      <CaseTable run={run} target={target} s={s} />
    </div>
  )
}

const Better = { High: 'high', Low: 'low' } as const
type Format = (f: I18n['fmt'], x: number | null) => string
type Row = { label: Key; key: keyof Side | Dimension; format: Format; better: (typeof Better)[keyof typeof Better]; judge?: boolean; group?: Key }
const pct: Format = (f, x) => f.pct(x)
const int: Format = (f, x) => f.num(x)
const oneDecimal: Format = (f, x) => f.num(x, 1)
const ROWS: Row[] = [
  { group: 'g_success', label: 'm_pass1', key: 'pass1', format: pct, better: Better.High },
  { label: 'm_passk', key: 'passAtK', format: pct, better: Better.High },
  { label: 'm_passhatk', key: 'passHatK', format: pct, better: Better.High },
  { label: 'm_assert', key: 'assertRate', format: pct, better: Better.High },
  ...DIMENSIONS.map((d, i): Row => ({ group: i === 0 ? 'g_judge' : undefined, label: dimKey(d), key: d, format: oneDecimal, better: Better.High, judge: true })),
  { group: 'g_eff', label: 'm_cost', key: 'costUsd', format: (f, x) => f.usd(x), better: Better.Low },
  { label: 'm_in', key: 'inputTokens', format: int, better: Better.Low },
  { label: 'm_out', key: 'outputTokens', format: int, better: Better.Low },
  { label: 'm_turns', key: 'turns', format: oneDecimal, better: Better.Low },
  { label: 'm_time', key: 'durationMs', format: (f, x) => f.secs(x), better: Better.Low },
  { label: 'm_tools', key: 'toolCalls', format: oneDecimal, better: Better.Low },
  { label: 'm_errors', key: 'errors', format: int, better: Better.Low },
]

function MetricsTable({ s }: { s: ModelSummary }) {
  const { t, fmt } = useI18n()
  const val = (side: Side, r: Row) => (r.judge ? side.judge?.[r.key as Dimension] ?? null : (side[r.key as keyof Side] as number | null))
  return (
    <Card className="lg:col-span-3">
      <CardHeader><CardTitle>{t('metrics_title')}</CardTitle><CardDescription>{t('metrics_desc')}</CardDescription></CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableHeader>
            <TableRow><TableHead className="pl-4">{t('col_metric')}</TableHead><TableHead className="text-right">{t('with')}</TableHead><TableHead className="text-right">{t('without')}</TableHead><TableHead className="pr-4 text-right">Δ</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {ROWS.map((r) => {
              const a = val(s.with, r), b = val(s.without, r)
              const d = a != null && b != null ? a - b : null
              const good = d != null && d !== 0 && (r.better === Better.High ? d > 0 : d < 0)
              return (
                <Fragment key={r.label}>
                  {r.group && <TableRow className="hover:bg-transparent"><TableCell colSpan={4} className="pt-4 pl-4 text-xs font-medium tracking-wide text-muted-foreground uppercase">{t(r.group)}</TableCell></TableRow>}
                  <TableRow>
                    <TableCell className="pl-4">{t(r.label)}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{r.format(fmt, a)}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{r.format(fmt, b)}</TableCell>
                    <TableCell className={cn('pr-4 text-right font-mono tabular-nums', d ? (good ? 'text-good' : 'text-bad') : 'text-muted-foreground')}>
                      {d == null || d === 0 ? '—' : `${d > 0 ? '▲' : '▼'} ${r.format(fmt, Math.abs(d))}`}
                    </TableCell>
                  </TableRow>
                </Fragment>
              )
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}

function JudgeChart({ s }: { s: ModelSummary }) {
  const { t, fmt } = useI18n()
  return (
    <Card className="lg:col-span-2">
      <CardHeader><CardTitle>{t('judge_title')}</CardTitle><CardDescription>{t('judge_desc')}</CardDescription></CardHeader>
      <CardContent className="space-y-5">
        <Legend />
        {!s.with.judge && !s.without.judge && <p className="text-sm text-muted-foreground">{t('judge_none')}</p>}
        {(s.with.judge || s.without.judge) && DIMENSIONS.map((d) => (
          <div key={d} className="space-y-1.5">
            <div className="text-sm">{t(dimKey(d))}</div>
            {CONDITIONS.map((c) => {
              const v = s[c].judge?.[d] ?? null
              return (
                <Tooltip key={c}>
                  <TooltipTrigger render={<div className="flex items-center gap-2 py-0.5" />}>
                    <div className="h-2.5 flex-1 rounded-r-[4px]">
                      <div className={cn('h-full rounded-r-[4px]', conditionBg[c])} style={{ width: `${((v ?? 0) / JUDGE_SCALE.max) * PERCENT}%` }} />
                    </div>
                    <span className="w-8 text-right font-mono text-xs tabular-nums text-muted-foreground">{fmt.num(v, 1)}</span>
                  </TooltipTrigger>
                  <TooltipContent>{t(dimKey(d))} · {t(c)}: {fmt.num(v, 2)} / {JUDGE_SCALE.max}</TooltipContent>
                </Tooltip>
              )
            })}
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function Pass({ trial }: { trial: Trial }) {
  const { t } = useI18n()
  if (trial.pass == null) return <Badge variant="outline">{t('pass_none')}</Badge>
  return trial.pass ? <Badge variant="secondary" className="text-good">{t('pass_yes')}</Badge> : <Badge variant="destructive">{t('pass_no')}</Badge>
}

function CaseTable({ run, target, s }: { run: Run; target: string; s: ModelSummary }) {
  const { t } = useI18n()
  const [open, setOpen] = useState<string | null>(null)
  const trials = (run.trials ?? []).filter((x) => x.target === target)
  const rate = (side: Side, id: string) => { const x = side.perCase.find((p) => p.id === id); return x ? `${x.c}/${x.n}` : '—' }
  return (
    <Card>
      <CardHeader><CardTitle>{t('cases_title')}</CardTitle><CardDescription>{t('cases_desc')}</CardDescription></CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">{t('col_case')}</TableHead><TableHead className="text-right">{t('col_pass_with')}</TableHead><TableHead className="text-right">{t('col_pass_without')}</TableHead>
              <TableHead className="text-right">{t('col_wtl')}</TableHead><TableHead className="pr-4 text-right">{t('col_trigger')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {run.suite.cases.map((c) => {
              const ts = trials.filter((x) => x.caseId === c.id)
              const w = ts.filter((x) => x.condition === Condition.With)
              const o = (k: OutcomeValue) => w.filter((x) => x.judge?.outcome === k).length
              const known = w.filter((x) => x.skillTriggered != null)
              return (
                <Fragment key={c.id}>
                  <TableRow className="cursor-pointer" onClick={() => setOpen(open === c.id ? null : c.id)}>
                    <TableCell className="pl-4 font-mono text-xs">
                      <button type="button" aria-expanded={open === c.id} onClick={(e) => { e.stopPropagation(); setOpen(open === c.id ? null : c.id) }} className="hover:underline">
                        {open === c.id ? '▾' : '▸'} {c.id}
                      </button>
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{rate(s.with, c.id)}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{rate(s.without, c.id)}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{o(Outcome.Win)}/{o(Outcome.Tie)}/{o(Outcome.Loss)}</TableCell>
                    <TableCell className="pr-4 text-right font-mono tabular-nums">{known.length ? `${known.filter((x) => x.skillTriggered).length}/${known.length}` : '—'}</TableCell>
                  </TableRow>
                  {open === c.id && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={5} className="bg-muted/30 p-4 whitespace-normal">
                        <p className="mb-1 text-xs text-muted-foreground uppercase">{t('prompt')}</p>
                        <p className="mb-4 text-sm">{c.prompt}</p>
                        {c.rubric && <><p className="mb-1 text-xs text-muted-foreground uppercase">{t('rubric')}</p><p className="mb-4 text-sm">{c.rubric}</p></>}
                        <div className="grid gap-4 md:grid-cols-2">
                          {CONDITIONS.map((cond) => (
                            <div key={cond} className="space-y-3">
                              <div className="flex items-center gap-1.5 text-sm font-medium"><span className={cn('size-2.5 rounded-sm', conditionBg[cond])} />{t(cond)}</div>
                              {ts.filter((x) => x.condition === cond).sort((a, b) => a.trial - b.trial).map((x) => <TrialCard key={x.trial} trial={x} />)}
                            </div>
                          ))}
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              )
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}

function TrialCard({ trial: x }: { trial: Trial }) {
  const { t, fmt } = useI18n()
  return (
    <div className="space-y-2 rounded-lg border bg-background p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs text-muted-foreground">#{x.trial}</span>
        <Pass trial={x} />
        {x.judge?.outcome && <Badge variant="outline">{t('outcome', { o: t(OUTCOME_KEY[x.judge.outcome]) })}</Badge>}
        {x.condition === Condition.With && x.skillTriggered != null && <Badge variant="outline">{x.skillTriggered ? t('skill_used') : t('skill_unused')}</Badge>}
        <span className="ml-auto font-mono text-xs text-muted-foreground">{fmt.usd(x.metrics.costUsd)} · {fmt.secs(x.metrics.durationMs)}{x.metrics.turns != null ? ` · ${t('turns_n', { n: x.metrics.turns })}` : ''}</span>
      </div>
      {x.error && <p className="font-mono text-xs text-bad">{x.error}</p>}
      {x.asserts.length > 0 && (
        <ul className="space-y-0.5 font-mono text-xs">
          {x.asserts.map((a, i) => (
            <li key={i} className={a.pass ? 'text-muted-foreground' : 'text-bad'}>
              {a.pass ? '✓' : '✕'} {a.not ? 'not ' : ''}{a.type} {a.file ? `${a.file}: ` : ''}<span className="break-all">{a.value}</span>{!a.pass && a.detail ? ` — ${a.detail}` : ''}
            </li>
          ))}
        </ul>
      )}
      {x.judge?.rationale && <p className="text-muted-foreground">{x.judge.rationale}</p>}
      {x.judge?.error && <p className="font-mono text-xs text-bad">{t('judge_error', { e: x.judge.error })}</p>}
      <details>
        <summary className="cursor-pointer text-xs text-muted-foreground">{t('final_reply')}</summary>
        <pre className="mt-2 max-h-72 overflow-auto font-mono text-xs whitespace-pre-wrap">{x.output || t('empty_reply')}</pre>
      </details>
    </div>
  )
}

function Methodology() {
  const { t } = useI18n()
  const items = Array.from({ length: METHOD_ITEMS }, (_, i) => [t(`m${i + 1}_t` as Key), t(`m${i + 1}_d` as Key)])
  return (
    <Card>
      <CardHeader><CardTitle>{t('method_title')}</CardTitle></CardHeader>
      <CardContent className="grid gap-4 text-sm md:grid-cols-2">
        {items.map(([title, d]) => <div key={title}><div className="font-medium">{title}</div><div className="text-muted-foreground">{d}</div></div>)}
      </CardContent>
    </Card>
  )
}
