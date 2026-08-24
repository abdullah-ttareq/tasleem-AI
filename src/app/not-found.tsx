import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { defaultLocale } from '@/i18n/routing'

/**
 * Root 404. It sits outside [locale], so it renders its own document
 * and falls back to the default locale's messages.
 */
export default async function NotFound() {
  const t = await getTranslations({ locale: defaultLocale, namespace: 'errors' })

  return (
    <html lang={defaultLocale} dir="rtl">
      <body>
        <div className="flex min-h-screen items-center justify-center bg-tas-bg px-5">
          <div className="w-full max-w-[440px] rounded-tas-md border border-tas-border bg-tas-surface p-7 text-center">
            <p dir="ltr" className="font-mono text-[13px] tracking-[0.14em] text-tas-muted-2">
              404
            </p>
            <h1 className="mt-3 font-head text-xl font-semibold text-tas-ink">
              {t('notFoundTitle')}
            </h1>
            <p className="mt-3 text-sm leading-[1.8] text-tas-text-2">{t('notFoundBody')}</p>
            <Link
              href={`/${defaultLocale}`}
              className="mt-6 inline-flex h-11 items-center justify-center rounded-tas-lg bg-tas-primary px-4 text-sm font-semibold text-white no-underline hover:bg-tas-primary-hover hover:no-underline"
            >
              {t('goHome')}
            </Link>
          </div>
        </div>
      </body>
    </html>
  )
}
