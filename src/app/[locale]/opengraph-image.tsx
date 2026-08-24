import { ImageResponse } from 'next/og'

/**
 * The card LinkedIn and X render when the link is shared.
 *
 * Declaring summary_large_image without supplying an image leaves a blank
 * rectangle, which looks worse than no card at all.
 *
 * Latin script only, and no decorative glyphs: the image generator ships
 * one Latin font and fails the whole render on any character it cannot
 * cover — Arabic and symbols included. The card therefore reads the same
 * in both locales rather than breaking in one of them.
 */
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'
export const alt = 'Tasleem — software project handover'

export default function OpengraphImage() {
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
            }}
          />
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: 32, fontWeight: 700, color: '#171717' }}>Tasleem</div>
            <div style={{ fontSize: 18, color: '#8A8A85', letterSpacing: 6 }}>TASLEEM</div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
          <div
            style={{
              fontSize: 62,
              fontWeight: 700,
              color: '#171717',
              lineHeight: 1.2,
              maxWidth: 1000,
            }}
          >
            Hand over the project, not just the code.
          </div>
          <div style={{ fontSize: 27, color: '#4A4A47', maxWidth: 940, lineHeight: 1.45 }}>
            Scans your project, extracts every service with the file and line that
            proves it, and opens a portal for the client and the technician.
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div style={{ height: 6, width: 110, background: '#6E2633', display: 'flex' }} />
          <div style={{ fontSize: 23, color: '#557467' }}>
            Secret values are never read or stored
          </div>
        </div>
      </div>
    ),
    size,
  )
}
