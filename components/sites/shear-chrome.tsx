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

/** The design's footer credit. */
export const SHEAR_CHROME_COPY = { credit: 'Built on Frequency' } as const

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
