import type { Locale } from '@/i18n/routing'

/**
 * A text the platform generated and must show in both locales.
 *
 * Only generated text uses this shape. UI labels live in messages/*.json
 * and user-authored text stays a plain string. See CONTEXT.md and
 * docs/database-schema.md §1.
 */
export type Localized = {
  ar: string
  en: string
}

export class LocalizedTextError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LocalizedTextError'
  }
}

/** True when the value carries a non-empty string for both locales. */
export function isLocalized(value: unknown): value is Localized {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.ar === 'string' &&
    candidate.ar.trim().length > 0 &&
    typeof candidate.en === 'string' &&
    candidate.en.trim().length > 0
  )
}

/**
 * Gate for every write to an `_i18n` column.
 *
 * The database `CHECK` only proves both keys exist; this proves they are
 * non-empty strings. Nothing writes a localized column without passing
 * through here.
 */
export function assertLocalized(value: unknown, field = 'value'): Localized {
  if (!isLocalized(value)) {
    throw new LocalizedTextError(
      `${field} must be { ar: string, en: string } with both locales non-empty.`,
    )
  }
  return { ar: value.ar.trim(), en: value.en.trim() }
}

/** Read the caller's locale out of a localized text. */
export function pick(value: Localized, locale: Locale): string {
  return value[locale]
}
