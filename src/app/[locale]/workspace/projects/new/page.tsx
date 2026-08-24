import { setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { isLocale } from '@/i18n/routing'
import { listClients } from '../../actions'
import { NewProjectForm } from './new-project-form'

export default async function NewProjectPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  const clients = await listClients()
  return <NewProjectForm locale={locale} clients={clients} />
}
