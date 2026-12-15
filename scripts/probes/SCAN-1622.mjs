#!/usr/bin/env node
// SCAN-1622: a business page's header button opens a Space, never the member beta sign-up (/join is sign-up only
// since LIVE-3662), and a builder or the walkthrough booking carries no header button pulling away from it.
import { readFileSync } from 'node:fs'

const pages = readFileSync('lib/frequency/site-pages.ts', 'utf8')
const site = readFileSync('lib/site.ts', 'utf8')
const bad = []
const door = pages.match(/export const OPERATOR_DOOR = '([^']+)'/)?.[1]
const canon = site.match(/export const OPERATOR_CTA_HREF = "([^"]+)"/)?.[1]
if (!door || door !== canon) bad.push(`the header's operator door (${door}) is not OPERATOR_CTA_HREF (${canon})`)
if (!/const OPERATOR_HEADER: HeaderCta = \{ href: OPERATOR_DOOR, label: 'Open your Space' \}/.test(pages)) bad.push('there is no Open your Space header action')
if (!/\[ROUTES\.pricing\]: \{[^}]*cta: OPERATOR_HEADER \}/.test(pages)) bad.push('/pricing still sends its header button to the member sign-up')
for (const p of ['/for', '/themes', '/vs']) if (!pages.includes(`'${p}': { ...DEFAULT_PAGE, cta: OPERATOR_HEADER }`)) bad.push(`${p} still sends its header button to the member sign-up`)
for (const p of ['[ROUTES.createSpace]', '[ROUTES.launchBusiness]', "'/free-spotlight'", "'/launch-your-website'", "'/post-your-event'", "'/start-a-series'", "'/email-marketing'", "'/walkthrough'"])
  if (!pages.includes(`${p}: ACTION_PAGE`)) bad.push(`${p} still carries a header button that leaves the page`)
if (bad.length) {
  console.error(`SCAN-1622: ${bad.length} gap(s):\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('SCAN-1622: business pages offer Open your Space in the header; builders and the walkthrough carry no header button.')
