import type { ReactNode } from 'react'
import { Brand } from './brand'
import { LocaleSwitch } from './locale-switch'

export type PageHeaderProps = {
  actions?: ReactNode
}

/** Sticky header used by public pages. Portal and workspace shells arrive in later phases. */
export function PageHeader({ actions }: PageHeaderProps) {
  return (
    <header className="sticky top-0 z-20 flex min-h-[68px] flex-wrap items-center gap-3.5 border-b border-tas-border bg-tas-surface px-4 tas-mobile:px-[30px]">
      <Brand />
      <div className="flex-1" />
      <LocaleSwitch />
      {actions}
    </header>
  )
}
