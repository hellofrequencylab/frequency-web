import { AIDEN_TYACK_CSS } from '@/components/sites/aiden-tyack-css'
import { toCraftsmanScope } from '@/lib/theme/craftsman'

// THE CRAFTSMAN SKIN (public, lib/theme/craftsman.ts). The private Aiden Tyack skin (components/sites/aiden-tyack-css.ts) moved onto the
// [data-house-theme="craftsman"] root with its art pointed at public/sites/craftsman: every token, the stitch, the band, the faces and the
// page chrome are the same measured sheet, so the two never drift, and the private sheet is never edited for Craftsman. Theme fence: this
// sheet only reaches the stand-alone render (ADR-1906).
const NIGHT = '[data-house-theme="craftsman"][data-th="night"]'
const BAND = '[data-role][data-tone="band"][data-role]'

/** Night turns the band bone (--at-band #ECE8DA, ink on it), but the shared sheet colours band eyebrows, leads and the secondary button
 *  (and the top bar line) with fixed light-on-pine tokens (khaki, sage-light, photo-text), so on Night they read pale on bone. Craftsman's own Night fix points
 *  them at the band's ink instead (LIVE-4333). Photo-backed bands keep their light text: they sit on a picture, not on the bone. */
const CRAFTSMAN_NIGHT_BAND_CSS = [
  `${NIGHT} ${BAND}:not(:has([data-part="item"]:only-child)) [data-part="eyebrow"]{color:var(--at-band-accent-text)}`,
  `${NIGHT} ${BAND}:not(:has([data-part="item"]:only-child)) [data-part="lead"],${NIGHT} [data-role="faq"][data-tone="band"][data-role] [data-part="answer"]{color:color-mix(in srgb,var(--at-on-band) 90%,var(--at-band))}`,
  `${NIGHT} ${BAND} [data-part="actions"] [data-part="cta"][data-kind="secondary"],${NIGHT} [data-role="hero"][data-tone="band"][data-role] [data-part="cta"][data-kind="secondary"],${NIGHT} [data-role="faq"][data-tone="band"][data-role] [data-part="actions"] [data-part="cta"]{color:var(--at-on-band)}`,
  `${NIGHT} .at-bar-line{color:color-mix(in srgb,var(--at-on-band) 78%,var(--at-band))}`,
  `${NIGHT} [data-role="hero"][data-tone="band"] [data-part="inner"]::after{opacity:.35;filter:invert(1)}`,
].join('')

export const CRAFTSMAN_CSS = toCraftsmanScope(AIDEN_TYACK_CSS) + CRAFTSMAN_NIGHT_BAND_CSS
