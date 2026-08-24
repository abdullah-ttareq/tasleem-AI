import type { ReactNode } from 'react'
import { notFound, redirect } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { isLocale } from '@/i18n/routing'
import { getOrganization, getViewer } from '@/lib/auth/session'
import { WorkspaceNav } from './workspace-nav'
import { WorkspaceHeader } from './workspace-header'

export default async function WorkspaceLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  // Guarded here as well as in middleware: a layout is the last place a
  // page can be reached from, so this is the one that must hold.
  const viewer = await getViewer()
  if (!viewer) redirect(`/${locale}/login`)

  const organization = await getOrganization()
  const t = await getTranslations('nav')

  return (
    <div className="flex min-h-screen flex-col bg-tas-bg tas-mobile:flex-row">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-3 focus:rounded-tas-lg focus:bg-tas-ink focus:px-4 focus:py-2 focus:text-tas-on-dark"
      >
        {t('workspace')}
      </a>

      <WorkspaceNav
        locale={locale}
        organizationName={organization?.name ?? t('workspace')}
        userName={viewer.profile?.full_name || viewer.email}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        <WorkspaceHeader locale={locale} />
        <div id="content" className="tas-scroll flex-1 overflow-auto px-4 py-6 tas-mobile:px-8 tas-mobile:py-8">
          {children}
        </div>
      </main>
    </div>
  )
}
