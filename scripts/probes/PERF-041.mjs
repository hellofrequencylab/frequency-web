#!/usr/bin/env node
// PERF-041: the Space page cover (FqSpaceChrome, both the Header and the Hero size) reaches the browser as
// a preload named in the HTML, not found late through a CSS background. An UPLOAD stays the stored file: owner
// ruling 2026-11-19 (PERF-012) keeps member photos off the paid image optimizer; only the local placeholder
// still goes through it.
// Measured 2026-12-02 on production, signed in, /spaces/danieltyack: the cover was the LCP at 2,656 ms, a
// 295KB 1600px JPEG whose download started at 2,210 ms (after first paint); the 1080px AVIF is 50KB.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const chrome = read('components/frequency/members/space/space-chrome.tsx')
const bg = read('components/frequency/site/pages/shared/photo-bg.ts')
const css = read('app/themes/frequency/space-page.css')
const bad = []
if (/url\('\$\{coverImage\}'\)/.test(chrome)) bad.push('a cover is still painted from an inline background the preload does not name')
if (!/optimizedPhoto\(coverImage, 1080\)/.test(chrome) || !/optimizedPhoto\(coverImage, 1920\)/.test(chrome)) bad.push('the cover URLs do not come from optimizedPhoto')
if ((chrome.match(/rel="preload" as="image"[^>]*fetchPriority="high"/g) || []).length < 2) bad.push('the cover is not preloaded per breakpoint')
if ((chrome.match(/style=\{coverStyle\}/g) || []).length < 2) bad.push('one of the two cover sizes skips the optimized style')
if (/frequencylocal|supabase/.test(bg) || !/OPTIMIZED_PREFIXES = \['\/brand\/', '\/images\/site\/'\]/.test(bg)) bad.push('photo-bg.ts sends a storage upload through the paid optimizer (PERF-012 ruling)')
if (!/:is\(\.fqs-hero,\.fqs-cover-img\)\{background-image:var\(--fqs-cover-sm,var\(--fqs-cover\)\)\}/.test(css)) bad.push('space-page.css does not pick the phone rendition')
if (bad.length) {
  console.error(`PERF-041 FAIL: ${bad.join('; ')}`)
  process.exit(1)
}
console.log('PERF-041 ok: the Space cover is preloaded from the HTML; uploads stay off the optimizer')
