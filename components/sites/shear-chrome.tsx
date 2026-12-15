// THE SHEAR CHROME (the "Shear Karma" design system: assets/Logos and the NavBar / SiteFooter components). PRIVATE to the Space
// `shear-karma` like its theme.
//
//   · THE LOCKUP: the round leaf-wreath mark with SHEAR KARMA set through its middle. It is a single-ink line drawing on a transparent
//     ground, never on a card: ink on Linen, sand on Evening and on the forest footer (the skin swaps them). The name is in the mark,
//     so the text name is kept for screen readers only. A Space that uploaded a logo of its own has it in place of the mark.
//   · THE CREDIT: the quiet line, never the badge, so the forest footer keeps its calm.
//
// Every size and colour is the skin's (components/sites/shear-css.ts, `.shk-*`); nothing here spells a value.

/** The design's marks (assets/Logos), served from public/: the supplied mark recoloured, nothing redrawn. */
export const SHEAR_MARK_SRC = { linen: '/sites/shear/logo/shear-karma-mark-ink.webp', evening: '/sites/shear/logo/shear-karma-mark-sand.webp' } as const

/** The design's footer words (components/SiteFooter): the credit, the trademark line under the mark, the studio's address lines,
 *  its three certifications and the three column titles. Used when the Space has not written a footer of its own. */
export const SHEAR_CHROME_COPY = {
  credit: 'Built on Frequency',
  line: 'Shear Karma… Changing lives one hair at a time.™',
  address: ['2810 Pio Pico Drive, Suite B', 'Carlsbad, CA 92008', '(760) 402-5844 · hello@shearkarma.com'],
  certifications: ['Certified California Green Business', 'Green Circle Salon', 'Kindness Certified 2026'],
  columns: { visit: 'Visit', belong: 'Belong', story: 'Story' },
} as const

interface FooterLink { label: string; href: string }
const VISIT = /salon|spa|healing|gathering|book/i
const BELONG = /member|collective|gift|rent|space/i

/** The design's footer columns from the site's own pages: Visit (the salon, spa, healing and gatherings), Belong (memberships, the
 *  Collective) and Story (everything else). A footer the Space wrote keeps its own columns. */
export function shearFooterColumns(links: readonly FooterLink[], saved: readonly { title: string; links: FooterLink[]; lines?: string[] }[] | null | undefined) {
  if (saved?.length) return saved.map((c) => ({ title: c.title, links: c.links, lines: c.lines }))
  const visit: FooterLink[] = []
  const belong: FooterLink[] = []
  const story: FooterLink[] = []
  for (const l of links) {
    if (/^home$/i.test(l.label)) continue
    ;(VISIT.test(l.label) ? visit : BELONG.test(l.label) ? belong : story).push(l)
  }
  const C = SHEAR_CHROME_COPY.columns
  return [{ title: C.visit, links: visit }, { title: C.belong, links: belong }, { title: C.story, links: story }].filter((c) => c.links.length > 0)
}

/** Under the mark in the forest footer: the trademark line in the italic face, the address lines, then the certifications as quiet
 *  outlined chips, as the design draws them. */
export function ShearFooterBrand() {
  const C = SHEAR_CHROME_COPY
  return (
    <>
      <p className="shk-footer-line">{C.line}</p>
      <address className="shk-footer-address">{C.address.map((a) => <span key={a}>{a}</span>)}</address>
      <ul className="shk-footer-certs">{C.certifications.map((c) => <li key={c}>{c}</li>)}</ul>
    </>
  )
}

export function ShearMark({ logoUrl = null }: { logoUrl?: string | null }) {
  if (logoUrl) {
    // eslint-disable-next-line @next/next/no-img-element -- the operator's own logo on an arbitrary host
    return <img src={logoUrl} alt="" className="shk-mark" width={56} height={56} />
  }
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- the theme's own mark, a static file */}
      <img src={SHEAR_MARK_SRC.linen} alt="" className="shk-mark shk-mark--linen" width={56} height={56} />
      {/* eslint-disable-next-line @next/next/no-img-element -- the theme's own mark, a static file */}
      <img src={SHEAR_MARK_SRC.evening} alt="" className="shk-mark shk-mark--evening" width={56} height={56} />
    </>
  )
}

export function ShearLogo({ name, logoUrl = null }: { name: string; logoUrl?: string | null }) {
  return (
    <span className="shk-logo">
      <ShearMark logoUrl={logoUrl} />
      <span className="shk-logo-name">{name}</span>
    </span>
  )
}
