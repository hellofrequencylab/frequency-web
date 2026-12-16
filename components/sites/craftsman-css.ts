import { AIDEN_TYACK_CSS } from '@/components/sites/aiden-tyack-css'
import { toCraftsmanScope } from '@/lib/theme/craftsman'

// THE CRAFTSMAN SKIN (public, lib/theme/craftsman.ts). The private Aiden Tyack skin (components/sites/aiden-tyack-css.ts) moved onto the
// [data-house-theme="craftsman"] root with its art pointed at public/sites/craftsman: every token, the stitch, the band, the faces and the
// page chrome are the same measured sheet, so the two never drift, and the private sheet is never edited for Craftsman. Theme fence: this
// sheet only reaches the stand-alone render (ADR-1906).
export const CRAFTSMAN_CSS = toCraftsmanScope(AIDEN_TYACK_CSS)
