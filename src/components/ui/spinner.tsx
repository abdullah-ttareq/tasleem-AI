import { cn } from '@/lib/utils/cn'

export type SpinnerProps = {
  label: string
  className?: string
}

export function Spinner({ label, className }: SpinnerProps) {
  return (
    <span role="status" className={cn('inline-flex items-center gap-2.5', className)}>
      <span
        aria-hidden
        className="size-4 animate-spin rounded-full border-2 border-tas-border border-t-tas-primary"
      />
      <span className="text-[13.5px] text-tas-muted">{label}</span>
    </span>
  )
}
