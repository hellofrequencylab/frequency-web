import { SHEAR_PALETTE } from '@/lib/theme/shear'

// THE SHEAR KARMA WEBSITE'S SHARE CARD (LIVE-3876, owner 2026-12-14: "Create a Shear Karma share card"). 1200x630, drawn by
// Satori in the site's own look: a linen ground, the ink wreath, the eyebrow in wide-tracked caps, the hero headline in light
// Playfair with its accent words in sage italic, a hairline over the site's domain, and on the right the golden-hour portrait
// in the arch every Shear portrait wears. No Frequency mark: a website stands alone (ADR-1723).
//
// Satori cannot read the CSS tokens, so the palette comes from lib/theme/shear.ts as literals.

export const SHEAR_CARD_SIZE = { width: 1200, height: 630 }

const P = SHEAR_PALETTE
const FALLBACK = 'Come home *to yourself.*'

interface ShearCardInput {
  /** The hero headline, `*words*` marking the italic accent; falls back to the theme's own line. */
  headline: string | null
  /** The small line over the headline (the site's tagline), or null for the theme's. */
  eyebrow: string | null
  domain: string
  /** Inlined data URLs (lib/og/load-shear-card-assets.ts). */
  mark: string
  portrait: string
}

/** Split `Come home *to yourself.*` into its plain and accent runs. Unbalanced marks read as plain text. */
export function shearHeadlineRuns(raw: string | null): { text: string; accent: boolean }[] {
  const text = (raw ?? '').replace(/\s+/g, ' ').trim() || FALLBACK
  const parts = text.split('*')
  if (parts.length % 2 === 0) return [{ text: text.replace(/\*/g, ''), accent: false }]
  return parts.map((t, i) => ({ text: t, accent: i % 2 === 1 })).filter((r) => r.text.length > 0)
}

function headlineSize(runs: { text: string }[]): number {
  const len = runs.reduce((n, r) => n + r.text.length, 0)
  return len <= 26 ? 76 : len <= 44 ? 64 : 52
}

export function ShearSiteCard({ headline, eyebrow, domain, mark, portrait }: ShearCardInput) {
  const runs = shearHeadlineRuns(headline)
  const size = headlineSize(runs)
  const line = (eyebrow?.trim() || 'Salon · Spa · Healing').toUpperCase()
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', backgroundColor: P.bg, fontFamily: 'Mona Sans' }}>
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: 680, padding: '56px 0 56px 72px' }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- Satori draws plain <img> */}
        <img src={mark} alt="" width={104} height={104} style={{ width: 104, height: 104 }} />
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

/** The published home page's hero words (title and eyebrow), read defensively from the website snapshot, so the card says what
 *  the site's own opening says. Null fields when the snapshot has no home hero. */
export function shearHomeHero(snapshot: unknown): { headline: string | null; eyebrow: string | null } {
  const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
  const pages = obj(snapshot) && Array.isArray(snapshot.pages) ? snapshot.pages : []
  const home = pages.find((p) => obj(p) && (p.slug === 'home' || p.slug === '')) as Record<string, unknown> | undefined
  const doc = home && obj(home.doc) ? home.doc : null
  const content = doc && Array.isArray(doc.content) ? doc.content : []
  const hero = content.find((b) => obj(b) && b.type === 'RoleHero') as Record<string, unknown> | undefined
  const props = hero && obj(hero.props) ? hero.props : {}
  const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
  return { headline: str(props.title, 90), eyebrow: str(props.eyebrow, 40) }
}
