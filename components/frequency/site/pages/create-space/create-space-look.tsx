'use client'

// The look, as two tight rows in the hero (Daniel, 2026-11-13): one row of theme buttons, one row of accent buttons,
// above the headline and beside the preview they restyle. Nothing here is a step and nothing blocks the Next button:
// New World and its first accent are already picked, so the rows only ever change a choice. The remembering is
// lib/create-space/last-kit.ts (a first-party cookie), written by the studio, not here.
import type { MegaThemeId } from '@/lib/theme/mega-theme'
import type { NicheChoice } from '@/lib/create-space/niche-choices'

interface LookRowsProps {
  kits: readonly { id: MegaThemeId; label: string }[]
  kit: MegaThemeId
  accents: readonly { name: string; fill: string }[]
  accentAt: number
  onKit: (id: MegaThemeId) => void
  onAccent: (at: number) => void
  niches?: readonly NicheChoice[]
  niche?: string | null
  onNiche?: (id: string) => void
  nicheDisabled?: boolean
  /** Show the theme and accent rows (LIVE-3518). The studio holds them back until a name is in, so the first screen
   *  asks one thing; the kind-of-business row stays, because it shapes the words the preview fills with. */
  looks?: boolean
}

export function LookRows({ kits, kit, accents, accentAt, onKit, onAccent, niches = [], niche, onNiche, nicheDisabled, looks = true }: LookRowsProps) {
  return (
    <div className="cs-look">
      {looks ? <>
      <div role="radiogroup" aria-label="Theme" className="cs-themes">
        {kits.map((k) => (
          <button key={k.id} type="button" role="radio" aria-checked={k.id === kit} className="cs-theme" onClick={() => onKit(k.id)}>{k.label}</button>
        ))}
      </div>
      <div role="radiogroup" aria-label="Accent" className="cs-swatches">
        {accents.map((a, i) => (
          <button key={a.name} type="button" role="radio" aria-checked={i === accentAt} aria-label={a.name} title={a.name} className="cs-swatch" onClick={() => onAccent(i)}>
            <i style={{ background: a.fill }} />
          </button>
        ))}
      </div>
      </> : null}
      {niches.length > 0 && onNiche && <div className="cs-niches">
        <span className="cs-label">What are you building?</span>
        <div role="radiogroup" aria-label="What are you building?" className="cs-themes">
          {niches.map((choice) => <button key={choice.slug} type="button" role="radio" aria-checked={choice.niche === niche} className="cs-theme" disabled={nicheDisabled} onClick={() => onNiche(choice.niche)}>{choice.label}</button>)}
        </div>
      </div>}
    </div>
  )
}
