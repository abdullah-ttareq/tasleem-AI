import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import {
  ArrowLeft,
  ArrowRight,
  FileSearch,
  KeyRound,
  Laptop,
  ScrollText,
  ShieldCheck,
  Sigma,
} from 'lucide-react'
import { Card } from '@/components/ui'
import { PageHeader } from '@/components/layout'
import { Link } from '@/i18n/routing'
import { isLocale } from '@/i18n/routing'

const promiseIcons = {
  secrets: KeyRound,
  local: Laptop,
  evidence: ScrollText,
  score: Sigma,
} as const

type PromiseKey = keyof typeof promiseIcons

export default async function LandingPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()

  setRequestLocale(locale)
  const t = await getTranslations('landing')
  const tAuth = await getTranslations('auth')

  // The forward arrow points the way the script runs.
  const Forward = locale === 'ar' ? ArrowLeft : ArrowRight

  const steps = ['step1', 'step2', 'step3', 'step4'] as const
  const promises = Object.keys(promiseIcons) as PromiseKey[]

  return (
    <div className="min-h-screen bg-tas-bg">
      <PageHeader auth />

      <main id="content" className="mx-auto max-w-[1040px] px-4 py-10 tas-mobile:px-8 tas-mobile:py-14">
        <section className="animate-tas-in">
          <h1 className="max-w-[18ch] font-head text-3xl leading-[1.35] font-semibold text-tas-ink tas-mobile:text-[42px]">
            {t('title')}
          </h1>
          <p className="mt-5 max-w-[62ch] text-base leading-[1.9] text-tas-ink-2">
            {t('lead')}
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/signup"
              className="inline-flex h-[50px] items-center gap-2 rounded-tas-lg bg-tas-primary px-6 text-[15px] font-semibold text-white no-underline transition-colors hover:bg-tas-primary-hover hover:no-underline"
            >
              <span>{t('ctaPrimary')}</span>
              <Forward size={17} aria-hidden />
            </Link>
            <Link
              href="/login"
              className="inline-flex h-[50px] items-center gap-2 rounded-tas-lg border border-tas-border bg-tas-surface px-5 text-sm text-tas-ink no-underline transition-colors hover:border-tas-ink hover:no-underline"
            >
              {tAuth('signIn')}
            </Link>
            <Link
              href="/privacy"
              className="inline-flex h-[50px] items-center gap-2 rounded-tas-lg border border-tas-border bg-tas-surface px-5 text-sm text-tas-ink no-underline transition-colors hover:border-tas-ink hover:no-underline"
            >
              <ShieldCheck size={16} aria-hidden />
              {t('promiseTitle')}
            </Link>
          </div>
        </section>

        <section className="mt-14" aria-labelledby="flow-heading">
          <h2
            id="flow-heading"
            className="mb-4 font-mono text-[11px] tracking-[0.14em] text-tas-muted-2"
            dir="ltr"
          >
            {t('flow.title')}
          </h2>
          <ol className="flex flex-wrap items-center gap-3 rounded-tas-lg border border-tas-border-soft bg-tas-surface p-4">
            {steps.map((step, index) => (
              <li key={step} className="flex flex-1 items-center gap-3">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-tas-border font-mono text-xs text-tas-muted">
                  {index + 1}
                </span>
                <span className="text-[13px] whitespace-nowrap text-tas-text-2">
                  {t(`flow.${step}`)}
                </span>
                {index < steps.length - 1 && (
                  <span aria-hidden className="h-px min-w-5 flex-1 bg-tas-primary" />
                )}
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-14" aria-labelledby="promises-heading">
          <div className="mb-4 flex items-center gap-3">
            <FileSearch size={18} aria-hidden className="text-tas-primary" />
            <h2 id="promises-heading" className="font-head text-xl font-semibold text-tas-ink">
              {t('promiseTitle')}
            </h2>
          </div>
          <ul className="grid gap-3.5 tas-mobile:grid-cols-2">
            {promises.map((key) => {
              const Icon = promiseIcons[key]
              return (
                <li key={key}>
                  <Card className="flex h-full items-start gap-3 p-5">
                    <Icon size={18} aria-hidden className="mt-0.5 shrink-0 text-tas-ok" />
                    <p className="text-[14.5px] leading-[1.85] text-tas-text-2">
                      {t(`promises.${key}`)}
                    </p>
                  </Card>
                </li>
              )
            })}
          </ul>
        </section>
      </main>

      <footer className="mx-auto flex max-w-[1040px] flex-wrap items-center gap-3.5 px-4 py-8 tas-mobile:px-8">
        <span dir="ltr" className="font-mono text-[11.5px] text-tas-muted-2">
          v0.1.0
        </span>
        <Link href="/privacy" className="text-[13px] text-tas-muted hover:text-tas-ink">
          {t('promiseTitle')}
        </Link>
      </footer>
    </div>
  )
}
