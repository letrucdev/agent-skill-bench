import { cn } from '@/lib/utils'

export function Logo({ className }: { className?: string }) {
  return <svg viewBox="0 0 24 24" className={cn('fill-foreground', className)} aria-hidden><path d="M12 2 23 21H1z" /></svg>
}
