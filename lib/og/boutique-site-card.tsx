import { BOUTIQUE_PALETTE } from '@/lib/theme/boutique'

// THE BOUTIQUE WEBSITE'S SHARE CARD (LIVE-4281): Shear's card (lib/og/shear-site-card.tsx) made public. 1200x630, drawn by Satori
// in the site's own look: a linen ground, the site's name as a light wide wordmark, the eyebrow in wide-tracked caps, the hero
// headline in light Playfair with its accent words in sage italic, a hairline over the site's domain, and on the right the
// golden-hour portrait in the theme's arch. No Frequency mark: a website stands alone (ADR-1723). The home hero is read by
// shearHomeHero (the same RoleHero shape).
//
// Satori cannot read the CSS tokens, so the palette comes from lib/theme/boutique.ts as literals.

export const BOUTIQUE_CARD_SIZE = { width: 1200, height: 630 }

const P = BOUTIQUE_PALETTE
const FALLBACK = 'Slow down, *you are here.*'

interface BoutiqueCardInput {
  /** The hero headline, `*words*` marking the italic accent; falls back to the theme's own line. */
  headline: string | null
  /** The small line over the headline (the site's tagline), or null for the theme's. */
  eyebrow: string | null
  domain: string
  /** The site's name, drawn as the light wide wordmark the site's header wears (no theme mark ships). */
  name: string
  /** Inlined data URL (lib/og/load-boutique-card-assets.ts). */
  portrait: string
}

/** Split `Slow down, *you are here.*` into its plain and accent runs. Unbalanced marks read as plain text. */
export function boutiqueHeadlineRuns(raw: string | null): { text: string; accent: boolean }[] {
  const text = (raw ?? '').replace(/\s+/g, ' ').trim() || FALLBACK
  const parts = text.split('*')
  if (parts.length % 2 === 0) return [{ text: text.replace(/\*/g, ''), accent: false }]
  return parts.map((t, i) => ({ text: t, accent: i % 2 === 1 })).filter((r) => r.text.length > 0)
}

function headlineSize(runs: { text: string }[]): number {
  const len = runs.reduce((n, r) => n + r.text.length, 0)
  return len <= 26 ? 76 : len <= 44 ? 64 : 52
}

export function BoutiqueSiteCard({ headline, eyebrow, domain, name, portrait }: BoutiqueCardInput) {
  const runs = boutiqueHeadlineRuns(headline)
  const size = headlineSize(runs)
  const line = (eyebrow?.trim() || 'Salon · Spa · Wellness').toUpperCase()
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', backgroundColor: P.bg, fontFamily: 'Mona Sans' }}>
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: 680, padding: '56px 0 56px 72px' }}>
        <span style={{ fontFamily: 'Playfair', fontSize: 30, letterSpacing: 6, color: P.ink }}>{name.toUpperCase().slice(0, 32)}</span>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: 26 }}>
            <div style={{ width: 40, height: 1, backgroundColor: P.primary, marginRight: 18 }} />
            <span style={{ fontSize: 17, letterSpacing: 5, color: P.primary }}>{line}</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', fontFamily: 'Playfair', fontSize: size, lineHeight: 1.08, color: P.ink, letterSpacing: -1 }}>
            {runs.map((r, i) => (
              <span key={i} style={{ fontStyle: r.accent ? 'italic' : 'normal', color: r.accent ? P.primary : P.ink, whiteSpace: 'pre' }}>
                {r.text}
              </span>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ width: 480, height: 1, backgroundColor: P.line, marginBottom: 20 }} />
          <span style={{ fontSize: 18, letterSpacing: 3, color: P.inkMuted }}>{domain.toUpperCase()}</span>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', width: 520, padding: '48px 56px 0 24px' }}>
        <div style={{ display: 'flex', width: 440, height: 582, borderRadius: '220px 220px 0 0', overflow: 'hidden', backgroundColor: P.sunken }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- Satori draws plain <img> */}
          <img src={portrait} alt="" width={440} height={582} style={{ width: 440, height: 582, objectFit: 'cover' }} />
        </div>
      </div>
    </div>
  )
}
