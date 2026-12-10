#!/usr/bin/env node
// LIVE-3390 (owner 2026-12-10: "I want the spaces to have 4 core styles they can chose from, that correspond with the
// theme styles"). Pins the consequence: four Space page looks exist, every website theme maps to one, the Space page
// chrome stamps the look on both trees (never on the console's AccentScope), the CSS styles each look, and the
// owner can pick one in Identity & Branding, saved through updateSpaceProfile.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const looks = read('lib/theme/space-looks.ts')
for (const id of ['bright', 'warm', 'night', 'bold']) if (!new RegExp(`id: '${id}'`).test(looks)) bad.push(`no ${id} look`)
const style = read('lib/theme/site-style.ts')
const themes = [...(style.match(/export type SiteThemeId = ([^\n]+)/)?.[1] ?? '').matchAll(/'([a-z-]+)'/g)].map((m) => m[1])
const map = looks.slice(looks.indexOf('THEME_SPACE_LOOK'))
for (const t of themes) if (!new RegExp(`(^|\\s)'?${t}'?: '(bright|warm|night|bold)'`, 'm').test(map)) bad.push(`theme ${t} has no look`)
const css = read('app/themes/frequency/space-page.css')
for (const id of ['warm', 'night', 'bold']) if (!css.includes(`[data-space-look="${id}"]`)) bad.push(`space-page.css does not style ${id}`)
const chrome = read('components/frequency/members/space/space-chrome.tsx')
if (!/\{\.\.\.lookAttrs\}/.test(chrome)) bad.push('the Space page chrome does not stamp the look')
for (const f of ['app/(main)/spaces/[slug]/(profile)/layout.tsx', 'app/(public)/spaces/[slug]/page.tsx'])
  if (!/look=\{spaceLookAttrs\(readSpaceLook\(/.test(read(f))) bad.push(`${f} does not pass the look`)
if (/space-looks/.test(read('app/(main)/spaces/[slug]/layout.tsx'))) bad.push('the console layout wears a look')
if (!/<SpaceLookPicker/.test(read('components/spaces/space-branding-form.tsx'))) bad.push('no look picker in Identity & Branding')
if (!/withSpaceLook\(prefs/.test(read('lib/spaces/profile-settings.ts'))) bad.push('updateSpaceProfile does not save the look')

if (bad.length) {
  console.error(`LIVE-3390 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3390 ok: four Space page looks, each theme mapped, picked in Identity & Branding')
