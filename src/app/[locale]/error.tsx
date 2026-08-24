'use client'

import { useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui'

/**
 * Error boundary for the locale segment.
 *
 * The message shown is generic; the underlying error goes to the console
 * only. Never surface raw error text to a user — it can carry paths or
 * values. See docs/build-plan.md rule 15.
 */
export default function LocaleError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const t = useTranslations('errors')
  const common = useTranslations('common')

  useEffect(() => {
    console.error('[tasleem] unhandled error', error.digest ?? error.message)
  }, [error])

  return (
    <div className="flex min-h-screen items-center justify-center bg-tas-bg px-5">
      <div className="w-full max-w-[440px] rounded-tas-md border border-tas-border border-t-[3px] border-t-tas-bad bg-tas-surface p-7 text-center">
        <h1 className="font-head text-xl font-semibold text-tas-ink">{t('title')}</h1>
        <p className="mt-3 text-sm leading-[1.8] text-tas-text-2">{t('body')}</p>
        <Button onClick={reset} className="mt-6 w-full" size="lg">
          {common('retry')}
        </Button>
      </div>
    </div>
  )
}
