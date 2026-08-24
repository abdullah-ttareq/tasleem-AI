import { ImageResponse } from 'next/og'
import { getTranslations } from 'next-intl/server'
import { defaultLocale, isLocale } from '@/i18n/routing'

/**
 * The card LinkedIn and X render when the link is shared.
 *
 * Declaring summary_large_image without supplying an image leaves a blank
 * rectangle, which looks worse than no card at all.
 */
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'
export const alt = 'Tasleem AI'

export default async function OpengraphImage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale: raw } = await params
  const locale = isLocale(raw) ? raw : defaultLocale
  const t = await getTranslations({ locale, namespace: 'landing' })
  const brand = await getTranslations({ locale, namespace: 'brand' })

  const isArabic = locale === 'ar'

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: '#F2EFE8',
          padding: 72,
          // Latin-only faces are all satori has here, so the Arabic
          // headline is rendered by the fallback. Direction still matters
          // for where the block sits.
          direction: isArabic ? 'rtl' : 'ltr',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 12,
              background: '#6E2633',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#F2EFE8',
              fontSize: 30,
              fontWeight: 700,
            }}
          >
            ✓
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: 34, fontWeight: 700, color: '#171717' }}>
              {brand('name')}
            </div>
            <div style={{ fontSize: 18, color: '#8A8A85', letterSpacing: 4 }}>TASLEEM</div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div
            style={{
              fontSize: 60,
              fontWeight: 700,
              color: '#171717',
              lineHeight: 1.25,
              maxWidth: 980,
            }}
          >
            {t('title')}
          </div>
          <div style={{ fontSize: 28, color: '#4A4A47', lineHeight: 1.5, maxWidth: 900 }}>
            {t('flow.step1')} · {t('flow.step2')} · {t('flow.step3')} · {t('flow.step4')}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ height: 6, width: 120, background: '#6E2633' }} />
          <div style={{ fontSize: 22, color: '#557467' }}>{t('promises.secrets')}</div>
        </div>
      </div>
    ),
    size,
  )
}
