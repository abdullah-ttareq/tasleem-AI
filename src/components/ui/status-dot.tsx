import { cn } from '@/lib/utils/cn'

export type StatusTone = 'ok' | 'warn' | 'bad' | 'neutral' | 'primary'

const tones: Record<StatusTone, string> = {
  ok: 'bg-tas-ok',
  warn: 'bg-tas-warn',
  bad: 'bg-tas-bad',
  neutral: 'bg-tas-muted',
  primary: 'bg-tas-primary',
}

export type StatusDotProps = {
  tone: StatusTone
  pulse?: boolean
  className?: string
}

/** A 6px state dot. Decorative — the adjacent label carries the meaning. */
export function StatusDot({ tone, pulse = false, className }: StatusDotProps) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-block size-1.5 shrink-0 rounded-full',
        tones[tone],
        pulse && 'animate-tas-pulse',
        className,
      )}
    />
  )
}
