import type { InputHTMLAttributes } from 'react'
import { cn } from '@/lib/utils/cn'

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  /** Codes, emails and paths read left-to-right in both locales. */
  mono?: boolean
}

export function Input({ className, mono = false, ...props }: InputProps) {
  return (
    <input
      dir={mono ? 'ltr' : undefined}
      className={cn(
        'h-12 w-full rounded-tas-lg border border-tas-border bg-tas-bg px-3.5',
        'text-[15px] text-tas-ink transition-colors outline-none',
        'placeholder:text-tas-muted-2 focus:border-tas-primary focus:bg-white',
        'disabled:cursor-not-allowed disabled:opacity-60',
        mono && 'font-mono text-sm tracking-[0.06em]',
        className,
      )}
      {...props}
    />
  )
}
