import { JUV_SCOPE_LINE } from '@/lib/theme/jack-up-the-vibe'

// THE JACK UP THE VIBE CHROME (design: the handoff's components/content/SiteHeader.jsx and SiteFooter.jsx, ui_kits/website/chrome.jsx).
// PRIVATE to the Space `jack-up-the-vibe` like its theme.
//
//   · THE LOCKUP: the tuning fork emblem (round) beside the name in Orbitron small caps. A Space that uploaded a logo has its logo in
//     place of the emblem, drawn round the same way.
//   · THE FOOTER NOTE: the scope statement the design keeps at the foot of every page ("This work is complementary and is not a
//     substitute for medical treatment, psychotherapy or addiction care."). A Space that wrote a footer note of its own shows its own.
//
// Every size and colour is the skin's (components/sites/jack-up-the-vibe-css.ts, `.juv-*`); nothing here spells a value.

/** The design's emblem (assets/emblem.png, the circular crop of the business card's mark), served from public/. */
export const JUV_EMBLEM_SRC = '/sites/jack-up-the-vibe/logo/emblem.webp'

/** The design's footer credit and the scope note used until the Space writes a note of its own. */
export const JUV_CHROME_COPY = { credit: 'Built on Frequency', note: JUV_SCOPE_LINE } as const

export function JackUpTheVibeMark({ logoUrl = null }: { logoUrl?: string | null }) {
  // eslint-disable-next-line @next/next/no-img-element -- the theme's own emblem, or the operator's logo on an arbitrary host
  return <img src={logoUrl || JUV_EMBLEM_SRC} alt="" className="juv-mark" width={38} height={38} />
}

export function JackUpTheVibeLogo({ name, logoUrl = null }: { name: string; logoUrl?: string | null }) {
  return (
    <span className="juv-logo">
      <JackUpTheVibeMark logoUrl={logoUrl} />
      <span className="juv-logo-name">{name}</span>
    </span>
  )
}
