'use client'

import { useTranslations } from 'next-intl'
import { Building2, FolderGit2, LayoutDashboard, MessageCircleQuestion, Settings } from 'lucide-react'
import { Link, usePathname, type Locale } from '@/i18n/routing'
import { Brand } from '@/components/layout'
import { cn } from '@/lib/utils/cn'

const ITEMS = [
  { href: '/workspace', key: 'home', icon: LayoutDashboard },
  { href: '/workspace/clients', key: 'clients', icon: Building2 },
  { href: '/workspace/projects', key: 'projects', icon: FolderGit2 },
  { href: '/workspace/questions', key: 'questions', icon: MessageCircleQuestion },
  { href: '/workspace/settings', key: 'settings', icon: Settings },
] as const

export function WorkspaceNav({
  locale,
  organizationName,
  userName,
}: {
  locale: Locale
  organizationName: string
  userName: string
}) {
  const t = useTranslations('nav')
  const pathname = usePathname()

  const isActive = (href: string) =>
    href === '/workspace' ? pathname === href : pathname.startsWith(href)

  return (
    <aside
      className={cn(
        'flex shrink-0 flex-col gap-3 border-b border-tas-border bg-tas-surface p-3',
        'tas-mobile:sticky tas-mobile:top-0 tas-mobile:h-screen tas-mobile:w-[216px] tas-mobile:border-b-0 tas-mobile:bg-tas-ink tas-mobile:px-0 tas-mobile:py-5',
        'tas-wide:w-[244px]',
      )}
    >
      <div className="tas-mobile:border-b tas-mobile:border-white/10 tas-mobile:px-4 tas-mobile:pb-4">
        <span className="tas-mobile:hidden">
          <Brand />
        </span>
        <span className="hidden tas-mobile:block">
          <Brand onDark />
        </span>
      </div>

      <nav
        aria-label={t('workspace')}
        className="tas-scroll flex gap-1.5 overflow-x-auto tas-mobile:flex-col tas-mobile:gap-px tas-mobile:overflow-visible tas-mobile:py-3"
      >
        {ITEMS.map(({ href, key, icon: Icon }) => {
          const active = isActive(href)
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex items-center gap-2.5 whitespace-nowrap no-underline transition-colors hover:no-underline',
                'rounded-tas-sm border px-3 py-2 text-sm',
                'tas-mobile:rounded-none tas-mobile:border-0 tas-mobile:border-s-2 tas-mobile:px-4 tas-mobile:py-2.5',
                active
                  ? 'border-tas-ink bg-tas-ink text-tas-bg tas-mobile:border-s-tas-primary tas-mobile:bg-transparent tas-mobile:text-tas-on-dark'
                  : 'border-tas-border bg-transparent text-tas-ink tas-mobile:border-s-transparent tas-mobile:text-tas-on-dark-2 tas-mobile:hover:text-tas-on-dark',
              )}
            >
              <Icon size={16} aria-hidden />
              <span>{t(key)}</span>
            </Link>
          )
        })}
      </nav>

      <div className="mt-auto hidden border-t border-white/10 px-4 pt-4 tas-mobile:block">
        <p className="truncate text-sm font-medium text-tas-on-dark">{organizationName}</p>
        <p className="truncate text-xs text-tas-on-dark-2" dir="ltr">
          {userName}
        </p>
      </div>
      <span className="sr-only">{locale}</span>
    </aside>
  )
}
