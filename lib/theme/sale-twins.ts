// A PRIVATE THEME'S PUBLIC TWIN ON SALE (owner 2026-12-17: Shear Karma checks out "for a year of Frequency and her own theme
// rights"). A Space that wears a private theme already owns that look; what is left to buy is its PUBLIC twin, so nobody else
// can wear a copy of it. The Own This Theme button on that Space offers the twin instead of the private theme (which is
// never for sale). Only Shear -> Boutique for now; the twin must also be on the sale list in ./exclusive-sale.ts, which the
// server re-checks. PURE, client-safe.

export interface SaleTwin {
  id: string
  label: string
}

const PUBLIC_TWIN_ON_SALE: Readonly<Record<string, SaleTwin>> = {
  shear: { id: 'boutique', label: 'Boutique' },
}

/** The public twin a Space wearing `themeId` may buy, or null. */
export function saleTwinOf(themeId: string | null | undefined): SaleTwin | null {
  return themeId ? PUBLIC_TWIN_ON_SALE[themeId] ?? null : null
}
