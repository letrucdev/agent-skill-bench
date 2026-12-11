import { Fragment, useState } from 'react'
import { Square, Trash2 } from 'lucide-react'
import { StatusBadge } from '@/App'
import { ConfirmButton, mutate } from '@/components/ConfirmButton'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useI18n, type Key } from '@/i18n'
import { num, pct, pts, secs, usd, usePoll } from '@/lib/format'
import { cn } from '@/lib/utils'
import { DIMENSIONS, type Dimension, type ModelSummary, type Run, type Side, type Trial } from '@/types'

const dimKey = (d: Dimension) => `dim_${d}` as Key

export function RunView({ id }: { id: string }) {
  const { t } = useI18n()
  const { data: run, error, reload } = usePoll<Run>(`/api/runs/${encodeURIComponent(id)}`, (r) => !r.status.done)
  if (error && !run) return <p className="text-bad">{t('load_error', { what: id, error })}</p>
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
                onConfirm={async () => { await mutate('POST', `/api/runs/${encodeURIComponent(run.id)}/cancel`); reload() }} />
            )}
            <ConfirmButton label={<><Trash2 />{t('delete_run')}</>} title={t('delete_run_title')} description={t('delete_run_desc', { id: run.id })} confirm={t('delete_run_confirm')} destructive
              onConfirm={async () => { await mutate('DELETE', `/api/runs/${encodeURIComponent(run.id)}`); location.hash = '#/' }} />
          </div>
        </div>
        <p className="max-w-3xl text-muted-foreground">{run.skill.description}</p>
        <p className="font-mono text-xs text-muted-foreground">
          {run.id} · {run.suite.name} · {t('run_meta', { cases: run.suite.cases.length, trials: run.opts.trials, targets: run.opts.targets.join(', '), budget: run.opts.budgetUsd })}{run.opts.judge ? '' : t('no_judge')}
        </p>
        {p && !run.status.done && (
          <div className="h-1 w-full max-w-md overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={p.done} aria-valuemax={p.total}>
            <div className="h-full bg-with transition-all" style={{ width: `${(p.done / p.total) * 100}%` }} />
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
      <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-with" />{t('with')}</span>
      <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-without" />{t('without')}</span>
    </div>
  )
}

function TargetView({ run, target, s }: { run: Run; target: string; s: ModelSummary }) {
  const { t } = useI18n()
  const ci = s.delta.ci95
  const costDelta = s.with.costUsd != null && s.without.costUsd ? s.with.costUsd / s.without.costUsd - 1 : null
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi title="Δ pass@1" value={pts(s.delta.pass1)} hint={t('kpi_delta_hint')}
          sub={<>{pct(s.with.pass1)} vs {pct(s.without.pass1)}{ci ? ` · CI 95% [${(ci[0] * 100).toFixed(0)}, ${(ci[1] * 100).toFixed(0)}]` : ''}{ci && ci[0] <= 0 && ci[1] >= 0 ? ` · ${t('not_significant')}` : ''}</>} />
        <Kpi title={t('kpi_win')} value={pct(s.pairwise.winRate)} hint={t('kpi_win_hint')} sub={t('kpi_win_sub', { win: s.pairwise.win, tie: s.pairwise.tie, loss: s.pairwise.loss })} />
        <Kpi title={t('kpi_trigger')} value={s.with.triggerRate == null ? t('unknown') : pct(s.with.triggerRate)} hint={t('kpi_trigger_hint')}
          sub={s.with.triggerRate == null ? t('kpi_trigger_none') : t('kpi_trigger_sub', { n: s.with.trials })} />
        <Kpi title={t('kpi_cost')} value={usd(s.with.costUsd)} hint={t('kpi_cost_hint')}
          sub={<>{t('kpi_cost_sub', { cost: usd(s.without.costUsd) })}{costDelta != null ? ` · ${costDelta > 0 ? '+' : ''}${(costDelta * 100).toFixed(0)}%` : ''}</>} />
      </div>
      <div className="grid gap-6 lg:grid-cols-5">
        <MetricsTable s={s} />
        <JudgeChart s={s} />
      </div>
      <CaseTable run={run} target={target} s={s} />
    </div>
  )
}

type Row = { label: Key; key: keyof Side | Dimension; fmt: (x: number | null) => string; better: 'high' | 'low'; judge?: boolean; group?: Key }
const ROWS: Row[] = [
  { group: 'g_success', label: 'm_pass1', key: 'pass1', fmt: pct, better: 'high' },
  { label: 'm_passk', key: 'passAtK', fmt: pct, better: 'high' },
  { label: 'm_passhatk', key: 'passHatK', fmt: pct, better: 'high' },
  { label: 'm_assert', key: 'assertRate', fmt: pct, better: 'high' },
  ...DIMENSIONS.map((d, i): Row => ({ group: i === 0 ? 'g_judge' : undefined, label: dimKey(d), key: d, fmt: (x) => num(x, 1), better: 'high', judge: true })),
  { group: 'g_eff', label: 'm_cost', key: 'costUsd', fmt: usd, better: 'low' },
  { label: 'm_in', key: 'inputTokens', fmt: (x) => num(x), better: 'low' },
  { label: 'm_out', key: 'outputTokens', fmt: (x) => num(x), better: 'low' },
  { label: 'm_turns', key: 'turns', fmt: (x) => num(x, 1), better: 'low' },
  { label: 'm_time', key: 'durationMs', fmt: secs, better: 'low' },
  { label: 'm_tools', key: 'toolCalls', fmt: (x) => num(x, 1), better: 'low' },
  { label: 'm_errors', key: 'errors', fmt: (x) => num(x), better: 'low' },
]

function MetricsTable({ s }: { s: ModelSummary }) {
  const { t } = useI18n()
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
              const good = d != null && d !== 0 && (r.better === 'high' ? d > 0 : d < 0)
              return (
                <Fragment key={r.label}>
                  {r.group && <TableRow className="hover:bg-transparent"><TableCell colSpan={4} className="pt-4 pl-4 text-xs font-medium tracking-wide text-muted-foreground uppercase">{t(r.group)}</TableCell></TableRow>}
                  <TableRow>
                    <TableCell className="pl-4">{t(r.label)}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{r.fmt(a)}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{r.fmt(b)}</TableCell>
                    <TableCell className={cn('pr-4 text-right font-mono tabular-nums', d ? (good ? 'text-good' : 'text-bad') : 'text-muted-foreground')}>
                      {d == null || d === 0 ? '—' : `${d > 0 ? '▲' : '▼'} ${r.fmt(Math.abs(d))}`}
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
  const { t } = useI18n()
  return (
    <Card className="lg:col-span-2">
      <CardHeader><CardTitle>{t('judge_title')}</CardTitle><CardDescription>{t('judge_desc')}</CardDescription></CardHeader>
      <CardContent className="space-y-5">
        <Legend />
        {!s.with.judge && !s.without.judge && <p className="text-sm text-muted-foreground">{t('judge_none')}</p>}
        {(s.with.judge || s.without.judge) && DIMENSIONS.map((d) => (
          <div key={d} className="space-y-1.5">
            <div className="text-sm">{t(dimKey(d))}</div>
            {(['with', 'without'] as const).map((c) => {
              const v = s[c].judge?.[d] ?? null
              return (
                <Tooltip key={c}>
                  <TooltipTrigger render={<div className="flex items-center gap-2 py-0.5" />}>
                    <div className="h-2.5 flex-1 rounded-r-[4px]">
                      <div className={cn('h-full rounded-r-[4px]', c === 'with' ? 'bg-with' : 'bg-without')} style={{ width: `${((v ?? 0) / 10) * 100}%` }} />
                    </div>
                    <span className="w-8 text-right font-mono text-xs tabular-nums text-muted-foreground">{num(v, 1)}</span>
                  </TooltipTrigger>
                  <TooltipContent>{t(dimKey(d))} · {t(c)}: {num(v, 2)} / 10</TooltipContent>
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
              const w = ts.filter((x) => x.condition === 'with')
              const o = (k: string) => w.filter((x) => x.judge?.outcome === k).length
              const known = w.filter((x) => x.skillTriggered != null)
              return (
                <Fragment key={c.id}>
                  <TableRow className="cursor-pointer" onClick={() => setOpen(open === c.id ? null : c.id)} aria-expanded={open === c.id}>
                    <TableCell className="pl-4 font-mono text-xs">{open === c.id ? '▾' : '▸'} {c.id}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{rate(s.with, c.id)}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{rate(s.without, c.id)}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{o('win')}/{o('tie')}/{o('loss')}</TableCell>
                    <TableCell className="pr-4 text-right font-mono tabular-nums">{known.length ? `${known.filter((x) => x.skillTriggered).length}/${known.length}` : '—'}</TableCell>
                  </TableRow>
                  {open === c.id && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={5} className="bg-muted/30 p-4 whitespace-normal">
                        <p className="mb-1 text-xs text-muted-foreground uppercase">{t('prompt')}</p>
                        <p className="mb-4 text-sm">{c.prompt}</p>
                        {c.rubric && <><p className="mb-1 text-xs text-muted-foreground uppercase">{t('rubric')}</p><p className="mb-4 text-sm">{c.rubric}</p></>}
                        <div className="grid gap-4 md:grid-cols-2">
                          {(['with', 'without'] as const).map((cond) => (
                            <div key={cond} className="space-y-3">
                              <div className="flex items-center gap-1.5 text-sm font-medium"><span className={cn('size-2.5 rounded-sm', cond === 'with' ? 'bg-with' : 'bg-without')} />{t(cond)}</div>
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
  const { t } = useI18n()
  const outcome = { win: 'o_win', tie: 'o_tie', loss: 'o_loss' } as const
  return (
    <div className="space-y-2 rounded-lg border bg-background p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs text-muted-foreground">#{x.trial}</span>
        <Pass trial={x} />
        {x.judge?.outcome && <Badge variant="outline">{t('outcome', { o: t(outcome[x.judge.outcome]) })}</Badge>}
        {x.condition === 'with' && x.skillTriggered != null && <Badge variant="outline">{x.skillTriggered ? t('skill_used') : t('skill_unused')}</Badge>}
        <span className="ml-auto font-mono text-xs text-muted-foreground">{usd(x.metrics.costUsd)} · {secs(x.metrics.durationMs)}{x.metrics.turns != null ? ` · ${t('turns_n', { n: num(x.metrics.turns) })}` : ''}</span>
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
  const items = [1, 2, 3, 4, 5].map((i) => [t(`m${i}_t` as Key), t(`m${i}_d` as Key)])
  return (
    <Card>
      <CardHeader><CardTitle>{t('method_title')}</CardTitle></CardHeader>
      <CardContent className="grid gap-4 text-sm md:grid-cols-2">
        {items.map(([title, d]) => <div key={title}><div className="font-medium">{title}</div><div className="text-muted-foreground">{d}</div></div>)}
      </CardContent>
    </Card>
  )
}
