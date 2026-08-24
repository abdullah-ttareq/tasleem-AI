import { cn } from '@/lib/utils/cn'
import type { StatusTone } from '@/components/ui'

export function toneForScore(score: number): StatusTone {
  if (score >= 80) return 'ok'
  if (score >= 50) return 'warn'
  return 'bad'
}

const fills: Record<StatusTone, string> = {
  ok: 'bg-tas-ok',
  warn: 'bg-tas-warn',
  bad: 'bg-tas-bad',
  neutral: 'bg-tas-muted',
  primary: 'bg-tas-primary',
}

/**
 * The reference's twenty-tick readiness meter.
 *
 * Presented as an img with a label so a screen reader gets the number
 * rather than twenty empty divs.
 */
export function ReadinessBar({
  score,
  label,
  className,
}: {
  score: number
  label: string
  className?: string
}) {
  const filled = Math.round(score / 5)
  const tone = toneForScore(score)

  return (
    <div
      className={cn('flex gap-[3px]', className)}
      role="img"
      aria-label={`${label}: ${score}/100`}
    >
      {Array.from({ length: 20 }, (_, index) => (
        <span
          key={index}
          aria-hidden
          className={cn(
            'h-2.5 flex-1 rounded-[2px] transition-colors',
            index < filled ? fills[tone] : 'bg-tas-border-soft',
          )}
        />
      ))}
    </div>
  )
}
