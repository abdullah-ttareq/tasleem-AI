import type { ReactNode } from 'react'
import { cn } from '@/lib/utils/cn'

export type FieldProps = {
  label: string
  htmlFor: string
  hint?: string
  error?: string
  children: ReactNode
  className?: string
}

/** Label + control + hint/error, wired for screen readers. */
export function Field({ label, htmlFor, hint, error, children, className }: FieldProps) {
  const describedBy = error ? `${htmlFor}-error` : hint ? `${htmlFor}-hint` : undefined

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <label htmlFor={htmlFor} className="text-sm font-semibold text-tas-ink">
        {label}
      </label>
      {children}
      {hint && !error && (
        <p id={describedBy} className="text-[13px] leading-relaxed text-tas-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={describedBy} role="alert" className="text-[13px] leading-relaxed text-tas-bad">
          {error}
        </p>
      )}
    </div>
  )
}
