#!/usr/bin/env node
// LIVE-4348: a public Celestial site's home and next-feast pages are the design's own Website template (owner 2026-12-17, "Design
// pages + matched blocks"), with neutral words and the Space's name, served by SitePage; the private template file is not edited.
import { existsSync, readFileSync } from 'node:fs'

const fail = []
if (!existsSync('components/sites/celestial-public.tsx')) fail.push('no public Celestial design pages')
else {
  const mod = readFileSync('components/sites/celestial-public.tsx', 'utf8')
  if (!/const NEUTRAL: \[/.test(mod) || !/A Frequency Program · Encinitas/.test(mod)) fail.push('the client words are not swapped out')
  if (!/import \{ CT_PAGE_STYLES, ctPageHtml \} from '\.\/celestial-table-public'/.test(mod)) fail.push('the pages do not draw the design template')
}
const site = readFileSync('components/sites/site-page.tsx', 'utf8')
if (!/const celPage = celestialPageOf\(siteStyle\.theme, pageSlug\)\n  if \(celPage\) \{/.test(site) || !/<CelestialPublicPage /.test(site)) fail.push('SitePage does not serve the design pages')
if (!existsSync('components/sites/celestial-public.test.ts')) fail.push('no guard against client words leaking')
if (fail.length) {
  console.error(`LIVE-4348 FAIL:\n  ${fail.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-4348 ok: public Celestial home and next-feast pages are the design template, neutral')
