import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { Card } from '@/components/ui'
import { PageHeader } from '@/components/layout'
import { Link, isLocale } from '@/i18n/routing'

const sections = ['secrets', 'scan', 'excluded', 'ai', 'retention'] as const

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale } = await params
  if (!isLocale(locale)) notFound()

  const t = await getTranslations({ locale, namespace: 'privacy' })
  return { title: t('title'), description: t('lead') }
}

export default async function PrivacyPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()

  setRequestLocale(locale)
  const t = await getTranslations('privacy')
  const common = await getTranslations('common')

  return (
    <div className="min-h-screen bg-tas-bg">
      <PageHeader auth />

      <main
        id="content"
        className="mx-auto max-w-[760px] px-4 py-10 tas-mobile:px-8 tas-mobile:py-14"
      >
        <article className="animate-tas-in">
          <h1 className="font-head text-[26px] font-semibold text-tas-ink">{t('title')}</h1>
          <p className="mt-3 text-base leading-[1.9] text-tas-text-2">{t('lead')}</p>

          <div className="mt-9 flex flex-col gap-4">
            {sections.map((key) => (
              <Card key={key} className="p-6">
                <h2 className="text-[15px] font-semibold text-tas-ink">
                  {t(`${key}Title`)}
                </h2>
                <p className="mt-2.5 text-[14.5px] leading-[1.9] text-tas-ink-2">
                  {t(`${key}Body`)}
                </p>
              </Card>
            ))}
          </div>

          <p className="mt-9">
            <Link href="/" className="text-sm text-tas-primary">
              {common('back')}
            </Link>
          </p>
        </article>
      </main>
    </div>
  )
}
