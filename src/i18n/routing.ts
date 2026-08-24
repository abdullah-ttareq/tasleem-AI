import { defineRouting } from 'next-intl/routing'
import { createNavigation } from 'next-intl/navigation'

/**
 * Two locales, Arabic first. A third locale is out of scope for
 * Release 1.0 — see docs/architecture.md.
 */
export const locales = ['ar', 'en'] as const
export type Locale = (typeof locales)[number]

export const defaultLocale: Locale = 'ar'

/** Text direction is a property of the locale, never of a component. */
export const localeDirection: Record<Locale, 'rtl' | 'ltr'> = {
  ar: 'rtl',
  en: 'ltr',
}

export const routing = defineRouting({
  locales,
  defaultLocale,
  localePrefix: 'always',
  localeCookie: { name: 'TASLEEM_LOCALE', maxAge: 60 * 60 * 24 * 365 },
})

export const { Link, redirect, usePathname, useRouter, getPathname } =
  createNavigation(routing)

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (locales as readonly string[]).includes(value)
}
