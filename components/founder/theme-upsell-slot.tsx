'use client'

import { OwnThisThemeButton } from '@/components/themes/own-this-theme-button'

// THE ONE-BUTTON THEME UPSELL SLOT (LIVE-4210, filled by LIVE-4204). The welcome step's look picker renders this under
// the theme the owner has picked. It is the "Own This Theme!" button (owner 2026-12-16: "The theme buyout upgrade should
// be a one button upsell"): it shows only when that theme is for sale to this Space and opens its own $997 checkout on
// this page, never the builder. Off (renders nothing) until THEME_EXCLUSIVES_ENABLED.

// Names for the themes that can be sold (owner 2026-12-16 22:06Z: Cyber Witch, Honey, Temple, Travel; "For Sale: Craftsman", LIVE-4332; Boutique, LIVE-4374). Any other theme never shows the button, so it needs none.
const SELLABLE_NAMES: Record<string, string> = {
  boutique: 'Boutique',
  craftsman: 'Craftsman',
  cyberwitch: 'Cyber Witch',
  'free-human': 'Honey',
  'temple-kit': 'Temple',
  travel: 'Travel',
}

export function ThemeUpsellSlot({ spaceId, themeId }: { spaceId: string; themeId: string }) {
  if (!SELLABLE_NAMES[themeId]) return null
  return <OwnThisThemeButton spaceId={spaceId} themeId={themeId} themeLabel={SELLABLE_NAMES[themeId]} />
}
