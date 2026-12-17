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
  // The one-photo bench band puts its words over the photo; on a phone the lead runs past the picture onto the band itself, which is
  // pine in Day and bone at Night. Night keeps that run-off dark so the light words stay readable.
  `${NIGHT} [data-role="gallery"][data-variant="carousel"]:has([data-part="item"]:only-child){background:var(--at-photo-shade)}`,
  `${NIGHT} .at-bar-line{color:color-mix(in srgb,var(--at-on-band) 78%,var(--at-band))}`,
  `${NIGHT} [data-role="hero"][data-tone="band"] [data-part="inner"]::after{opacity:.35;filter:invert(1)}`,
].join('')

const R = '[data-house-theme="craftsman"]'

/** The Join page's sign-up card (the shared ProfileJoin block, components/page-editor/blocks/profile.tsx) draws its fields and button
 *  with the member sheet's .input / .mu-label / .btn, which on a website fall back to Frequency's own fields and iridescent button, and
 *  on Night read dark on pine. Craftsman dresses them like its own form fields: labels in the label face, raised fields with the stitch,
 *  the leather button (launch check 2026-12-16). Scoped to the Craftsman root, so no other theme and no member page changes. */
const CRAFTSMAN_SIGNUP_CSS = [
  `${R} #join .mu-label{display:block;margin-bottom:8px;font-family:var(--at-font-body);font-weight:600;font-size:11.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--at-text)}`,
  `${R} #join .input{display:block;width:calc(100% - 12px);margin-inline:6px;min-height:50px;padding:0 16px;border:1px solid var(--at-line-strong);border-radius:var(--at-r-control);background:var(--at-raised);color:var(--at-text);font-family:var(--at-font-body);font-size:16px;outline:2px dashed var(--at-khaki);outline-offset:5px}`,
  `${R} #join .input:focus-visible{outline:2px dashed var(--at-accent-text);outline-offset:5px}`,
  `${R} #join .btn.pa{min-height:52px;padding:0 24px;border:0;border-radius:var(--at-r-control);background:var(--at-accent) var(--at-grain-hide);color:var(--at-on-accent);font-family:var(--at-font-body);font-weight:600;font-size:13px;letter-spacing:.12em;text-transform:uppercase;box-shadow:var(--at-shadow-card);outline:var(--at-frame) color-mix(in srgb,var(--at-on-accent) 55%,transparent);outline-offset:-4px;animation:none}`,
  `${R} #join .eyebrow{color:var(--at-accent-text)}`,
  `${R}[data-th="night"] :is(input,textarea)::placeholder{color:var(--at-text-subtle);opacity:1}`,
  `${R} #join .rounded-card{border-radius:var(--at-r-card);background:var(--at-surface);border-color:var(--at-line)}`,
].join('')

export const CRAFTSMAN_CSS = toCraftsmanScope(AIDEN_TYACK_CSS) + CRAFTSMAN_NIGHT_BAND_CSS + CRAFTSMAN_SIGNUP_CSS
