import { setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { isLocale } from '@/i18n/routing'
import { getOrganization } from '@/lib/auth/session'
import { SettingsForm } from './settings-form'

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  const organization = await getOrganization()
  if (!organization) notFound()

  return <SettingsForm locale={locale} organization={organization} />
}
