#!/usr/bin/env node
// LIVE-3390 (owner 2026-12-10 01:57Z: "NEVER modify the core theme"). The four Space page looks shipped in #6124 changed
// the core Frequency theme on the in-app Space page and were reverted. Pins the consequence: no look module, no look CSS,
// the Space page chrome stamps no look and the branding form offers no look picker.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
if (existsSync('lib/theme/space-looks.ts')) bad.push('lib/theme/space-looks.ts is back')
if (read('app/themes/frequency/space-page.css').includes('data-space-look')) bad.push('space-page.css styles a Space page look')
if (/\blook\??:/.test(read('components/frequency/members/space/space-chrome.tsx'))) bad.push('the Space page chrome takes a look')
if (/SpaceLookPicker|spaceLook/.test(read('components/spaces/space-branding-form.tsx'))) bad.push('the branding form offers a look picker')
for (const f of ['app/(main)/spaces/[slug]/(profile)/layout.tsx', 'app/(public)/spaces/[slug]/page.tsx'])
  if (/space-looks|spaceLookAttrs/.test(read(f))) bad.push(`${f} passes a look`)

if (bad.length) {
  console.error(`LIVE-3390 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3390 ok: every Space page wears the core Frequency theme, no looks')
