#!/usr/bin/env node
// PERF-041: the Space page cover (FqSpaceChrome, both the Header and the Hero size) reaches the browser as
// an optimizer rendition named in the HTML, not as the raw storage upload found late through a CSS background.
// Measured 2026-12-02 on production, signed in, /spaces/danieltyack: the cover was the LCP at 2,656 ms, a
// 295KB 1600px JPEG whose download started at 2,210 ms (after first paint); the 1080px AVIF is 50KB.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const chrome = read('components/frequency/members/space/space-chrome.tsx')
const bg = read('components/frequency/site/pages/shared/photo-bg.ts')
const css = read('app/themes/frequency/space-page.css')
const bad = []
if (/url\('\$\{coverImage\}'\)/.test(chrome)) bad.push('a cover still paints the raw upload as its background')
if (!/optimizedCover\(coverImage, 1080\)/.test(chrome) || !/optimizedCover\(coverImage, 1920\)/.test(chrome)) bad.push('the cover renditions do not come from optimizedCover')
if ((chrome.match(/rel="preload" as="image"[^>]*fetchPriority="high"/g) || []).length < 2) bad.push('the cover is not preloaded per breakpoint')
if ((chrome.match(/style=\{coverStyle\}/g) || []).length < 2) bad.push('one of the two cover sizes skips the optimized style')
if (!/export function optimizedCover/.test(bg) || !/api\\\.frequencylocal\\\.com/.test(bg)) bad.push('optimizedCover does not rewrite the storage host')
if (!/:is\(\.fqs-hero,\.fqs-cover-img\)\{background-image:var\(--fqs-cover-sm,var\(--fqs-cover\)\)\}/.test(css)) bad.push('space-page.css does not pick the phone rendition')
if (bad.length) {
  console.error(`PERF-041 FAIL: ${bad.join('; ')}`)
  process.exit(1)
}
console.log('PERF-041 ok: the Space cover is an optimizer rendition, preloaded per breakpoint')
