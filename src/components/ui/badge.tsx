import type { ReactNode } from 'react'
import { cn } from '@/lib/utils/cn'
import type { StatusTone } from './status-dot'

const tones: Record<StatusTone, string> = {
  ok: 'border-tas-ok text-tas-ok',
  warn: 'border-tas-warn text-tas-warn',
  bad: 'border-tas-bad text-tas-bad',
  neutral: 'border-tas-border text-tas-text-2',
  primary: 'border-tas-primary text-tas-primary',
}

export type BadgeProps = {
  tone?: StatusTone
  mono?: boolean
  children: ReactNode
  className?: string
}

export function Badge({ tone = 'neutral', mono = false, children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-tas-sm border px-2 py-0.5 text-xs',
        tones[tone],
        mono && 'font-mono tracking-[0.1em]',
        className,
      )}
    >
      {children}
    </span>
  )
}
