import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound, redirect } from 'next/navigation'
import { isLocale } from '@/i18n/routing'
import { getViewer } from '@/lib/auth/session'
import { AuthForm } from '../auth-form'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  const t = await getTranslations({ locale, namespace: 'auth' })
  return { title: t('signUpTitle') }
}

export default async function SignUpPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  if (await getViewer()) redirect(`/${locale}/workspace`)

  const t = await getTranslations('auth')

  return (
    <>
      <h1 className="font-head text-[25px] leading-[1.4] font-semibold text-tas-ink">
        {t('signUpTitle')}
      </h1>
      <p className="mt-2.5 mb-7 text-[15px] leading-[1.8] text-tas-text-2">{t('signUpSub')}</p>
      <AuthForm mode="sign-up" locale={locale} />
    </>
  )
}
