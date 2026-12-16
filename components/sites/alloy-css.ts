import { COPPER_ARMORY_CSS, COPPER_ARMORY_KIT_CSS } from '@/components/sites/copper-armory-css'
import { ALLOY_METAL_CSS, ALLOY_ROOT } from '@/lib/theme/alloy'

// THE ALLOY SKIN. Alloy is the public twin of the private Copper Armory forge (lib/theme/alloy.ts), so its sheets are the
// forge's own with the root renamed, never retyped, plus the three metals. ALLOY_KIT_CSS dresses the website kit and the
// Spotlight (components/sites/alloy-site.tsx); ALLOY_CSS dresses native blocks on any other page and the editor canvas.

const FORGE_ROOT = '[data-house-theme="copper-armory"]'

/** The kit's sheet: tokens bound to the self-hosted faces, the page base, then the metals. */
export const ALLOY_KIT_CSS = COPPER_ARMORY_KIT_CSS.replaceAll(FORGE_ROOT, ALLOY_ROOT) + ALLOY_METAL_CSS

/** Native blocks in the forge (the Services role sheet re-pointed at the tokens), then the metals. */
export const ALLOY_CSS = COPPER_ARMORY_CSS.replaceAll(FORGE_ROOT, ALLOY_ROOT) + ALLOY_METAL_CSS

/** The editor canvas wears the theme under its own marker. */
export function alloyEditorCss(): string {
  return ALLOY_CSS.replaceAll(ALLOY_ROOT, '[data-website-theme="Alloy"]')
}
