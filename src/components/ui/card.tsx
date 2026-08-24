import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/utils/cn'

export type CardProps = HTMLAttributes<HTMLDivElement> & {
  /** Coloured rule along the top edge, as used on the reference's cards. */
  accent?: 'none' | 'primary' | 'ok'
  children: ReactNode
}

const accents = {
  none: '',
  primary: 'border-t-[3px] border-t-tas-primary',
  ok: 'border-t-[3px] border-t-tas-ok',
} as const

export function Card({ accent = 'none', className, children, ...props }: CardProps) {
  return (
    <div
      className={cn(
        'rounded-tas-md border border-tas-border bg-tas-surface',
        accents[accent],
        className,
      )}
      {...props}
    >
      {children}
    </div>
  )
}
