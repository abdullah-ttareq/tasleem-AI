import { getTranslations } from 'next-intl/server'
import { LogOut } from 'lucide-react'
import { LocaleSwitch } from '@/components/layout'
import type { Locale } from '@/i18n/routing'
import { signOut } from '../(auth)/actions'

export async function WorkspaceHeader({ locale }: { locale: Locale }) {
  const t = await getTranslations('common')

  return (
    <header className="sticky top-0 z-20 flex min-h-[70px] flex-wrap items-center gap-3.5 border-b border-tas-border bg-tas-surface/90 px-4 backdrop-blur tas-mobile:px-7">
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
  )
}
