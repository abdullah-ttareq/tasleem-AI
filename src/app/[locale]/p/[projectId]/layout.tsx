import type { ReactNode } from 'react'
import { notFound, redirect } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { LogOut } from 'lucide-react'
import { Brand, LocaleSwitch } from '@/components/layout'
import { isLocale } from '@/i18n/routing'
import { getViewer } from '@/lib/auth/session'
import { signOut } from '../../(auth)/actions'

export default async function PortalLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ locale: string; projectId: string }>
}) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  const viewer = await getViewer()
  if (!viewer) redirect(`/${locale}/login`)

  const t = await getTranslations('common')

  return (
    <div className="min-h-screen bg-tas-bg">
      <header className="sticky top-0 z-20 flex min-h-[68px] flex-wrap items-center gap-3.5 border-b border-tas-border bg-tas-surface px-4 tas-mobile:px-[30px]">
        <Brand />
        <div className="flex-1" />
        <LocaleSwitch />
        <form action={signOut}>
          <input type="hidden" name="locale" value={locale} />
          <button
            type="submit"
            className="flex h-9 cursor-pointer items-center gap-2 rounded-tas-lg border border-tas-border bg-tas-surface px-3 font-body text-[13.5px] text-tas-ink transition-colors hover:border-tas-ink"
          >
            <LogOut size={15} aria-hidden />
            <span>{t('signOut')}</span>
          </button>
        </form>
      </header>

      <main id="content" className="mx-auto max-w-[1040px] px-4 py-8 tas-mobile:px-8 tas-mobile:py-10">
        {children}
      </main>
    </div>
  )
}
