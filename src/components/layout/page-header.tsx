import type { ReactNode } from 'react'
import { getTranslations } from 'next-intl/server'
import { Brand } from './brand'
import { LocaleSwitch } from './locale-switch'
import { Link } from '@/i18n/routing'

export type PageHeaderProps = {
  /** Show sign-in and sign-up links. Off on the auth pages themselves. */
  auth?: boolean
  actions?: ReactNode
}

/** Sticky header used by public pages. */
export async function PageHeader({ auth = false, actions }: PageHeaderProps) {
  const t = await getTranslations('auth')

  return (
    <header className="sticky top-0 z-20 flex min-h-[68px] flex-wrap items-center gap-3.5 border-b border-tas-border bg-tas-surface px-4 tas-mobile:px-[30px]">
      <Brand />
      <div className="flex-1" />
      <LocaleSwitch />

      {auth && (
        <nav className="flex items-center gap-2.5">
          <Link
            href="/login"
            className="flex h-9 items-center rounded-tas-lg border border-tas-border bg-tas-surface px-3.5 text-[13.5px] text-tas-ink no-underline transition-colors hover:border-tas-ink hover:no-underline"
          >
            {t('signIn')}
          </Link>
          <Link
            href="/signup"
            className="flex h-9 items-center rounded-tas-lg bg-tas-primary px-3.5 text-[13.5px] font-semibold text-white no-underline transition-colors hover:bg-tas-primary-hover hover:no-underline"
          >
            {t('signUp')}
          </Link>
        </nav>
      )}

      {actions}
    </header>
  )
}
