'use client'

import { useParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useTransition } from 'react'
import { locales, usePathname, useRouter, type Locale } from '@/i18n/routing'
import { cn } from '@/lib/utils/cn'

/**
 * Arabic | English, matching the reference's underlined pair.
 *
 * The choice is carried in the URL and mirrored to a cookie by
 * next-intl. It is not application state, so no localStorage —
 * see docs/build-plan.md rule 3.
 */
export function LocaleSwitch({ className }: { className?: string }) {
  const t = useTranslations('common')
  const router = useRouter()
  const pathname = usePathname()
  const params = useParams()
  const [isPending, startTransition] = useTransition()

  const active = (params.locale as Locale | undefined) ?? 'ar'
  const labels: Record<Locale, string> = { ar: t('arabic'), en: t('english') }

  function switchTo(next: Locale) {
    if (next === active) return
    startTransition(() => {
      router.replace(pathname, { locale: next })
    })
  }

  return (
    <div
      className={cn('flex items-center gap-2', className)}
      role="group"
      aria-label={t('language')}
    >
      {locales.map((locale, index) => (
        <span key={locale} className="flex items-center gap-2">
          {index > 0 && (
            <span aria-hidden className="text-tas-border">
              |
            </span>
          )}
          <button
            type="button"
            onClick={() => switchTo(locale)}
            disabled={isPending}
            aria-current={locale === active ? 'true' : undefined}
            className={cn(
              'cursor-pointer border-none bg-transparent p-0 font-body text-[13px] transition-colors',
              'underline-offset-4 disabled:cursor-wait',
              locale === active
                ? 'font-semibold text-tas-primary underline'
                : 'text-tas-muted no-underline hover:text-tas-ink',
            )}
          >
            {labels[locale]}
          </button>
        </span>
      ))}
    </div>
  )
}
