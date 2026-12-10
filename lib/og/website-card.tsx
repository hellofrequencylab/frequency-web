// THE MEMBER WEBSITE'S SHARE CARD (SCAN-1614). Every published website on its own host (a custom domain or
// <slug>.frequencylocal.com) shares a designed 1200x630 card instead of a raw cover photo: the Space's cover
// full-bleed under a dark scrim, its logo and name at the top, the website hero's headline large at the
// bottom, and the site's own domain under a rule in the site's accent. No Frequency mark and no Frequency
// palette: a website stands alone (ADR-1723). The Menswork theme keeps its own card (menswork-site-card.tsx).
//
// Satori cannot read the CSS tokens, so the only colours here are the site's own accent and neutral greys
// (literals, like every other card in lib/og). The face is Hanken Grotesk from the Stage set, a plain grotesk
// that reads as no one's brand.

export const WEBSITE_CARD_SIZE = { width: 1200, height: 630 }

const INK = '#0E1116'
const WHITE = '#FFFFFF'
const SOFT = '#D5D9E0'
const FACE = 'Hanken Grotesk, Nunito'

interface WebsiteCardInput {
  brandName: string
  /** The hero headline (`*word*` marks are stripped), else the Space's tagline. */
  headline: string | null
  domain: string
  /** The site's own accent hex, when it set one. */
  accent: string | null
  /** Inlined data URLs (lib/og/remote-image.ts), or null. */
  logo: string | null
  cover: string | null
}

function clamp(text: string, max: number): string {
  const t = text.replace(/\*/g, '').replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`
}

function headlineSize(text: string): number {
  if (text.length <= 28) return 72
  if (text.length <= 52) return 60
  return 50
}

/** A six-digit hex the site set, else white. Anything else could break Satori's colour parse. */
function websiteCardAccent(accent: string | null | undefined): string {
  return accent && /^#[0-9a-f]{6}$/i.test(accent.trim()) ? accent.trim() : WHITE
}

export function WebsiteCard({ brandName, headline, domain, accent, logo, cover }: WebsiteCardInput) {
  const name = clamp(brandName, 40)
  // With no headline, the name itself is the big line, and the top row carries only the logo.
  const line = headline ? clamp(headline, 80) : name
  const nameOnTop = !!headline
  const tint = websiteCardAccent(accent)
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', backgroundColor: INK, fontFamily: FACE }}>
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element -- Satori draws plain <img>
        <img src={cover} alt="" width={1200} height={630} style={{ position: 'absolute', top: 0, left: 0, width: 1200, height: 630, objectFit: 'cover' }} />
      ) : (
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: 1200,
            height: 630,
            display: 'flex',
            backgroundImage: `radial-gradient(circle at 82% 18%, ${tint}66 0%, ${tint}00 58%), radial-gradient(circle at 8% 110%, ${tint}33 0%, ${tint}00 50%)`,
          }}
        />
      )}
      {/* The words sit on a scrim that rises from the bottom, so any photo stays legible. */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: 1200,
          height: 630,
          display: 'flex',
          backgroundImage:
            'linear-gradient(180deg, rgba(14,17,22,0.55) 0%, rgba(14,17,22,0.12) 26%, rgba(14,17,22,0.2) 44%, rgba(14,17,22,0.82) 72%, rgba(14,17,22,0.96) 100%)',
        }}
      />
      <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: '100%', height: '100%', padding: '52px 64px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
          {logo && (
            <div style={{ display: 'flex', width: 92, height: 92, borderRadius: 20, backgroundColor: WHITE, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- Satori draws plain <img> */}
              <img src={logo} alt="" width={80} height={80} style={{ width: 80, height: 80, objectFit: 'contain' }} />
            </div>
          )}
          {nameOnTop && <div style={{ display: 'flex', fontWeight: 700, fontSize: 40, lineHeight: 1.05, color: WHITE, maxWidth: 900 }}>{name}</div>}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontWeight: 700, fontSize: headlineSize(line), lineHeight: 1.06, letterSpacing: '-0.01em', color: WHITE, maxWidth: 1000 }}>
            {line}
          </div>
          <div style={{ display: 'flex', width: 120, height: 6, borderRadius: 3, backgroundColor: tint, marginTop: 30 }} />
          <div style={{ display: 'flex', marginTop: 18, fontWeight: 500, fontSize: 26, color: SOFT }}>{domain}</div>
        </div>
      </div>
    </div>
  )
}
