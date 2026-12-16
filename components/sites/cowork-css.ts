import { MELD_CSS } from '@/components/sites/meld-css'
import { MELD_TOKENS_CSS } from '@/lib/theme/meld'
import { COWORK_ACCENT_CSS, COWORK_ROOT, COWORK_TOKENS_CSS, toCowork } from '@/lib/theme/cowork'

// THE CO-WORK SKIN (public, lib/theme/cowork.ts). Meld's whole skin (components/sites/meld-css.ts: its token sheet, Frequency's
// native role blocks re-pointed at its tokens, its element rules and the export's component sheet), re-pointed at
// [data-house-theme="cowork"] so a Co-Work site wears exactly what a Meld site does. The token sheet is Co-Work's own (it adds the
// Register dial's Dusk), and the accent families follow it. Meld's private files are read, never changed.

const meldSkin = MELD_CSS.startsWith(MELD_TOKENS_CSS) ? MELD_CSS.slice(MELD_TOKENS_CSS.length) : MELD_CSS

/** The text on a filled control follows the accent family, and the Dusk register keeps its own cream page. */
const LAYER = `${COWORK_ROOT}.hs-root{background:var(--ml-surface);color:var(--ml-ink)}`

export const COWORK_CSS = `${COWORK_TOKENS_CSS}${COWORK_ACCENT_CSS}${toCowork(meldSkin)}${LAYER}`

