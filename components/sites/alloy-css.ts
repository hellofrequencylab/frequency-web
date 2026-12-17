import { COPPER_ARMORY_CSS, COPPER_ARMORY_KIT_CSS } from '@/components/sites/copper-armory-css'
import { ALLOY_METAL_CSS, ALLOY_ROOT } from '@/lib/theme/alloy'

// THE ALLOY SKIN. Alloy draws with the shared `--ca-*` component kit, so its sheets start from the kit's own with the root
// renamed, never retyped, then the alchemist's study and the three metals (ALLOY_METAL_CSS, lib/theme/alloy.ts) restate every
// ground, ink, face and plate under Alloy's root. ALLOY_KIT_CSS dresses the website kit and the
// Spotlight (components/sites/alloy-site.tsx); ALLOY_CSS dresses native blocks on any other page and the editor canvas.

const KIT_ROOT = '[data-house-theme="copper-armory"]'

/** The kit's sheet: tokens bound to the self-hosted faces, the page base, then the metals. */
export const ALLOY_KIT_CSS = COPPER_ARMORY_KIT_CSS.replaceAll(KIT_ROOT, ALLOY_ROOT) + ALLOY_METAL_CSS

/** Native blocks in the study (the Services role sheet re-pointed at the tokens), then the metals. */
export const ALLOY_CSS = COPPER_ARMORY_CSS.replaceAll(KIT_ROOT, ALLOY_ROOT) + ALLOY_METAL_CSS

/** The editor canvas wears the theme under its own marker. */
export function alloyEditorCss(): string {
  return ALLOY_CSS.replaceAll(ALLOY_ROOT, '[data-website-theme="Alloy"]')
}
