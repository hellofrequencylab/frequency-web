#!/usr/bin/env node
// LIVE-3505 (owner 2026-12-10: "fix and finish it all", on the Hearts on Fire build). Pins the consequence: the Hearts on
// Fire website's Contact page wears the kit (the export's frame, header, strip and footer around the live contact form)
// instead of the old house site in another theme, and the Spotlight no longer forces a full screen height that left an
// empty band above the owner's blocks.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const pub = read('components/sites/hearts-on-fire-public.tsx')
if (!/export async function HofContactPage/.test(pub)) bad.push('no Hearts on Fire Contact page')
if (!/<ContactFormBlock /.test(pub) || !/HOF_HEADER\.about/.test(pub) || !/HOF_FOOTER/.test(pub.slice(pub.indexOf('HofContactPage')))) bad.push('the Contact page is not the kit frame around the live form')
const site = read('components/sites/site-page.tsx')
if (!/pageSlug === SITE_CONTACT_SLUG[^\n]*hofPageOf\(/.test(site) || !/<HofContactPage /.test(site)) bad.push('the website does not send its Contact page to the kit')
const sp = read('components/spotlight/hearts-on-fire-kit-layouts.tsx')
if (/min-height:100vh/.test(sp)) bad.push('the Spotlight still forces a full screen height above the owner\'s blocks')

if (bad.length) {
  console.error(`LIVE-3505 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3505 ok: the Hearts on Fire Contact page wears the kit and the Spotlight sits flush')
