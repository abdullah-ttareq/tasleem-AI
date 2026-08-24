import { redirect } from 'next/navigation'
import { defaultLocale, isLocale } from '@/i18n/routing'

/** The projects list is the workspace home; keep one canonical route. */
export default async function ProjectsPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  redirect(`/${isLocale(locale) ? locale : defaultLocale}/workspace`)
}
