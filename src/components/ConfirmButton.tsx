import { useState } from 'react'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/i18n'

/** Sends a mutating request to the dashboard API and throws its error message. */
export async function mutate(method: 'POST' | 'DELETE', url: string) {
  const res = await fetch(url, { method })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error ?? `${res.status} ${res.statusText}`)
  return body
}

type Props = {
  label: React.ReactNode; title: string; description: string; confirm: string
  onConfirm: () => Promise<unknown>; destructive?: boolean
  size?: 'sm' | 'default' | 'icon-sm'; variant?: 'outline' | 'ghost' | 'destructive'; ariaLabel?: string
}

/** A button that asks for confirmation in a dialog, then runs `onConfirm` and shows its error if it fails. */
export function ConfirmButton({ label, title, description, confirm, onConfirm, destructive, size = 'sm', variant = 'outline', ariaLabel }: Props) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async () => {
    setBusy(true); setError(null)
    try { await onConfirm(); setOpen(false) } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return (
    <AlertDialog open={open} onOpenChange={(o) => { setOpen(o); setError(null) }}>
      <AlertDialogTrigger render={<Button type="button" size={size} aria-label={ariaLabel} onClick={(e) => e.stopPropagation()}
        // Destructive triggers are red at rest, not only inside the dialog.
        variant={destructive && variant === 'outline' ? 'destructive' : variant}
        className={destructive ? 'text-destructive hover:bg-destructive/15 hover:text-destructive' : undefined} />}>{label}</AlertDialogTrigger>
      <AlertDialogContent onClick={(e) => e.stopPropagation()}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription className="wrap-anywhere">{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {error && <p className="text-sm wrap-anywhere text-bad">{error}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t('cancel')}</AlertDialogCancel>
          <AlertDialogAction variant={destructive ? 'destructive' : 'default'} disabled={busy} onClick={run}>{busy ? t('working') : confirm}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
