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
  return { title: t('signInTitle') }
}

export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ next?: string }>
}) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  // Already signed in: no reason to show a sign-in form.
  if (await getViewer()) redirect(`/${locale}/workspace`)

  const { next } = await searchParams
  const t = await getTranslations('auth')

  return (
    <>
      <h1 className="font-head text-[25px] leading-[1.4] font-semibold text-tas-ink">
        {t('signInTitle')}
      </h1>
      <p className="mt-2.5 mb-7 text-[15px] leading-[1.8] text-tas-text-2">{t('signInSub')}</p>
      <AuthForm
        mode="sign-in"
        locale={locale}
        {...(next?.startsWith('/') ? { next } : {})}
      />
    </>
  )
}
