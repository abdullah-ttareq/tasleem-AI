import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils/cn'

export type BrandProps = {
  onDark?: boolean
  className?: string
}

/**
 * The wordmark: Arabic name beside a latin monospace mark, exactly as
 * the reference pairs them. A text logo — no image asset.
 */
export function Brand({ onDark = false, className }: BrandProps) {
  const t = useTranslations('brand')

  return (
    <div className={cn('flex items-baseline gap-2.5', className)}>
      <span
        className={cn(
          'text-[15px] font-semibold tracking-[0.02em]',
          onDark ? 'text-tas-on-dark' : 'text-tas-ink',
        )}
      >
        {t('name')}
      </span>
      <span
        dir="ltr"
        className={cn(
          'font-mono text-[10.5px] tracking-[0.16em]',
          onDark ? 'text-tas-muted-2' : 'text-tas-muted-2',
        )}
      >
        {t('mark')}
      </span>
    </div>
  )
}
