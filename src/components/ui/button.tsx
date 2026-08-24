import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/utils/cn'

type Variant = 'primary' | 'secondary' | 'ghost' | 'ok' | 'danger'
type Size = 'sm' | 'md' | 'lg'

const variants: Record<Variant, string> = {
  primary:
    'border-none bg-tas-primary text-white hover:bg-tas-primary-hover font-semibold',
  secondary:
    'border border-tas-border bg-tas-surface text-tas-ink hover:border-tas-ink',
  ghost: 'border-none bg-transparent text-tas-primary hover:text-tas-ink',
  ok: 'border-none bg-tas-ok text-white hover:bg-tas-ok-hover font-semibold',
  danger:
    'border border-tas-border bg-transparent text-tas-bad hover:border-tas-bad',
}

const sizes: Record<Size, string> = {
  sm: 'h-9 px-3 text-[13px] rounded-tas-lg',
  md: 'h-10 px-4 text-sm rounded-tas-lg',
  lg: 'h-[50px] px-4 text-[15px] rounded-tas-lg',
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: Size
  children: ReactNode
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(
        'inline-flex cursor-pointer items-center justify-center gap-2 font-body transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}
