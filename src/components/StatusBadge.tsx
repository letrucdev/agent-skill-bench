import { Phase } from '../../bench/shared.mjs'
import { Badge } from '@/components/ui/badge'
import { useI18n } from '@/i18n/context'
import type { Key } from '@/i18n/strings'
import type { Run } from '@/types'

const ACTIVE: Record<string, Key> = { [Phase.Queued]: 'phase_queued', [Phase.Running]: 'phase_running', [Phase.Judging]: 'phase_judging' }

export function StatusBadge({ status }: { status: Run['status'] }) {
  const { t } = useI18n()
  const p = status.progress
  if (status.phase === Phase.Done) return <Badge variant="secondary">● {t('phase_done')}</Badge>
  if (status.phase === Phase.Failed) return <Badge variant="destructive">✕ {t('phase_failed')}</Badge>
  if (status.phase === Phase.Cancelled) return <Badge variant="outline">■ {t('phase_cancelled')}</Badge>
  return <Badge variant="outline" className="gap-1.5"><span className="size-1.5 animate-pulse rounded-full bg-with" />{ACTIVE[status.phase] ? t(ACTIVE[status.phase]) : status.phase}{p ? ` ${p.done}/${p.total}` : ''}</Badge>
}
