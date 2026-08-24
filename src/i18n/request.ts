import { getRequestConfig } from 'next-intl/server'
import { defaultLocale, isLocale } from './routing'

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale
  const locale = isLocale(requested) ? requested : defaultLocale

  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
    // Latin digits inside Arabic text, matching the reference.
    formats: {
      number: { default: { useGrouping: true } },
    },
  }
})
