import type { ReactNode } from 'react'
import { cn } from '@/lib/utils/cn'

export type EmptyStateProps = {
  icon?: ReactNode
  title: string
  body?: string
  action?: ReactNode
  className?: string
}

/** Every list needs one of these. See docs/build-plan.md rule 5. */
export function EmptyState({ icon, title, body, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-3.5 px-6 py-12 text-center',
        className,
      )}
    >
      {icon && (
        <div
          aria-hidden
          className="flex size-12 items-center justify-center rounded-tas-md border border-tas-border bg-tas-bg text-tas-muted"
        >
          {icon}
        </div>
      )}
      <p className="text-base font-semibold text-tas-ink">{title}</p>
      {body && (
        <p className="max-w-[340px] text-[13.5px] leading-relaxed text-tas-muted">{body}</p>
      )}
      {action}
    </div>
  )
}
