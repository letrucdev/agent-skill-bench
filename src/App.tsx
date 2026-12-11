import { useEffect, useState } from 'react'
import { Bot, Play, Power, Trash2 } from 'lucide-react'
import { AgentGuide } from '@/AgentGuide'
import { ConfirmButton, mutate } from '@/components/ConfirmButton'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { TooltipProvider } from '@/components/ui/tooltip'
import { I18nProvider, LANGS, useI18n, type Key, type Lang } from '@/i18n'
import { bytes, pct, pts, usePoll } from '@/lib/format'
import { cn } from '@/lib/utils'
import { NewRun } from '@/NewRun'
import { RunView } from '@/RunView'
import type { Run } from '@/types'

const useHash = () => {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => setHash(location.hash)
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  return hash
}

const PHASE: Record<string, Key> = { queued: 'phase_queued', 'running agents': 'phase_running', judging: 'phase_judging' }

export function StatusBadge({ status }: { status: Run['status'] }) {
  const { t } = useI18n()
  const p = status.progress
  if (status.phase === 'done') return <Badge variant="secondary">● {t('phase_done')}</Badge>
  if (status.phase === 'failed') return <Badge variant="destructive">✕ {t('phase_failed')}</Badge>
  if (status.phase === 'cancelled') return <Badge variant="outline">■ {t('phase_cancelled')}</Badge>
  return <Badge variant="outline" className="gap-1.5"><span className="size-1.5 animate-pulse rounded-full bg-with" />{PHASE[status.phase] ? t(PHASE[status.phase]) : status.phase}{p ? ` ${p.done}/${p.total}` : ''}</Badge>
}

export default function App() {
  return <I18nProvider><TooltipProvider><Shell /></TooltipProvider></I18nProvider>
}

function Shell() {
  const { t, lang, setLang } = useI18n()
  const hash = useHash()
  const [stopped, setStopped] = useState(false)
  const id = hash.match(/^#\/runs\/(.+)$/)?.[1]
  if (stopped) return <Stopped />
  return (
    <>
      <header className="sticky top-0 z-10 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-6">
          <a href="#/" className="flex items-center gap-2 font-semibold tracking-tight">
            <svg viewBox="0 0 24 24" className="size-5 fill-foreground" aria-hidden><path d="M12 2 23 21H1z" /></svg>
            Skill Bench
          </a>
          <span className="hidden text-muted-foreground sm:inline">/</span>
          <span className="hidden text-sm text-muted-foreground sm:inline">{t('tagline')}</span>
          <nav className="ml-auto flex items-center gap-2">
            <ConfirmButton label={<Power />} ariaLabel={t('shutdown')} size="icon-sm" variant="ghost" title={t('shutdown_title')} description={t('shutdown_desc')}
              confirm={t('shutdown_confirm')} destructive onConfirm={async () => { await mutate('POST', '/api/shutdown'); setStopped(true) }} />
            <div role="group" aria-label={t('language')} className="ml-1 flex rounded-lg border p-0.5">
              {(Object.keys(LANGS) as Lang[]).map((l) => (
                <button key={l} type="button" title={LANGS[l]} aria-pressed={lang === l} onClick={() => setLang(l)}
                  className={cn('rounded-md px-2 py-0.5 font-mono text-xs uppercase', lang === l ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:text-foreground')}>{l}</button>
              ))}
            </div>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-10">
        {id ? <RunView id={decodeURIComponent(id)} /> : hash === '#/new' ? <NewRun /> : hash === '#/agent' ? <AgentGuide /> : <RunList />}
      </main>
    </>
  )
}

function Stopped() {
  const { t } = useI18n()
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-4 px-6">
      <svg viewBox="0 0 24 24" className="size-8 fill-foreground" aria-hidden><path d="M12 2 23 21H1z" /></svg>
      <h1 className="text-3xl font-semibold tracking-tight">{t('stopped_title')}</h1>
      <p className="text-muted-foreground">{t('stopped_desc')}</p>
      <pre className="rounded-lg border bg-muted/30 p-3 font-mono text-sm">npm run dev</pre>
    </main>
  )
}

type Storage = { runs: number; runsBytes: number; tempBytes: number; tempDir: string }

function StorageBar({ runs, onChange }: { runs: Run[]; onChange: () => void }) {
  const { t } = useI18n()
  const { data: st, reload } = usePoll<Storage>('/api/storage', () => false)
  const [note, setNote] = useState<string | null>(null)
  const finished = runs.filter((r) => r.status.done).length
  const after = (msg: string) => { setNote(msg); reload(); onChange() }
  return (
    <Card size="sm">
      <CardContent className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <div className="text-sm font-medium">{t('storage_title')}</div>
          <div className="font-mono text-xs text-muted-foreground">{st ? t('storage_desc', { runs: st.runs, runsBytes: bytes(st.runsBytes), tempBytes: bytes(st.tempBytes) }) : t('loading')}</div>
          {note && <div className="text-xs text-good">{note}</div>}
        </div>
        <ConfirmButton label={t('cleanup')} title={t('cleanup_title')} description={t('cleanup_desc', { dir: st?.tempDir ?? '' })} confirm={t('cleanup_confirm')}
          onConfirm={async () => { const r = await mutate('POST', '/api/cleanup'); after(t('cleanup_done', { bytes: bytes(r.freedBytes), n: r.removed })) }} />
        <ConfirmButton label={<><Trash2 />{t('delete_all')}</>} title={t('delete_all_title')} description={t('delete_all_desc', { n: finished })} confirm={t('delete_all_confirm')} destructive
          onConfirm={async () => { const r = await mutate('DELETE', '/api/runs'); after(t('delete_all_done', { n: r.deleted })) }} />
      </CardContent>
    </Card>
  )
}

function RunList() {
  const { t } = useI18n()
  const { data, error, reload } = usePoll<Run[]>('/api/runs', (rs) => rs.some((r) => !r.status.done))
  return (
    <div className="space-y-8">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-semibold tracking-tight">{t('runs_title')}</h1>
          <div className="ml-auto flex gap-2">
            <a href="#/agent" className={buttonVariants({ variant: 'outline' })}><Bot />{t('nav_agent')}</a>
            <a href="#/new" className={buttonVariants()}><Play />{t('nav_new')}</a>
          </div>
        </div>
        <p className="mt-2 text-muted-foreground">{t('runs_lead')}</p>
      </div>
      {data && <StorageBar runs={data} onChange={reload} />}
      {error && <p className="text-sm text-bad">{t('load_error', { what: '/api/runs', error })}</p>}
      {data && data.length === 0 && <EmptyState />}
      {data && data.length > 0 && (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">{t('col_run')}</TableHead><TableHead>{t('col_skill')}</TableHead><TableHead>{t('col_suite')}</TableHead><TableHead>{t('col_status')}</TableHead>
                <TableHead className="text-right">{t('col_delta')}</TableHead><TableHead className="text-right">{t('col_win')}</TableHead><TableHead className="w-10 pr-2" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((r) => {
                const targets = Object.entries(r.summary ?? {})
                return (
                  <TableRow key={r.id} className="cursor-pointer" onClick={() => { location.hash = `#/runs/${encodeURIComponent(r.id)}` }}>
                    <TableCell className="pl-4 font-mono text-xs">{r.id}</TableCell>
                    <TableCell className="font-medium">{r.skill.name}</TableCell>
                    <TableCell className="text-muted-foreground">{r.suite.name} · {t('suite_size', { cases: r.suite.cases.length, trials: r.opts.trials })}</TableCell>
                    <TableCell><StatusBadge status={r.status} /></TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{targets.map(([k, s]) => <div key={k}>{pts(s.delta.pass1)}</div>)}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{targets.map(([k, s]) => <div key={k}>{pct(s.pairwise.winRate)}</div>)}</TableCell>
                    <TableCell className="pr-2">
                      <ConfirmButton label={<Trash2 />} ariaLabel={`${t('delete_run')} ${r.id}`} size="icon-sm" variant="ghost" title={t('delete_run_title')} description={t('delete_run_desc', { id: r.id })}
                        confirm={t('delete_run_confirm')} destructive onConfirm={async () => { await mutate('DELETE', `/api/runs/${encodeURIComponent(r.id)}`); reload() }} />
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  )
}

function EmptyState() {
  const { t } = useI18n()
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('empty_title')}</CardTitle>
        <CardDescription>{t('empty_desc')}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-3 text-sm">
        <span>{t('empty_agent')}</span>
        <a href="#/agent" className={buttonVariants({ size: 'sm', variant: 'outline' })}>{t('nav_agent')} →</a>
        <a href="#/new" className={buttonVariants({ size: 'sm' })}>{t('nav_new')}</a>
      </CardContent>
    </Card>
  )
}
