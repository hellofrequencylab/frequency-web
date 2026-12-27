// LIVE-4897: the website contact receipt (message receipt and list welcome) wears the Space's own theme letter for every
// theme that has a letter builder in lib/theme, not only the private kits. Fails when a site theme id with a letter file
// is neither dressed by lib/crm/contact-ack-themed.ts nor mapped in lib/crm/contact-ack-kits.ts (unless it is named in
// LEFT_OUT below with its reason), or when the receipt no longer reaches the map.
import { existsSync, readdirSync, readFileSync } from 'node:fs'

// Letter files whose name is not the site theme id they belong to.
const FILE_THEME = { 'nocturne-kit-email.ts': ['midnight'], 'free-human-email.ts': ['free-human'] }
// Themes with a letter file that the receipt does not wear yet, and why.
const LEFT_OUT = { 'new-world': 'contact-ack-themed.test.ts pins its receipt to the platform note; needs an owner call' }

const bad = []
const themes = new Set()
for (const f of readdirSync('lib/theme')) {
  if (f.endsWith('.test.ts')) continue
  if (f === 'house-kit-email.ts') {
    const m = readFileSync('lib/theme/house-kit-email.ts', 'utf8').match(/export type HouseKitEmailTheme = ([^\n]+)/)
    if (!m) bad.push('HouseKitEmailTheme is gone')
    else for (const t of m[1].matchAll(/'([a-z0-9-]+)'/g)) themes.add(t[1])
  } else if (FILE_THEME[f]) FILE_THEME[f].forEach((t) => themes.add(t))
  else if (f.endsWith('-kit-email.ts')) themes.add(f.replace(/-kit-email\.ts$/, '').replace(/^(network|temple)$/, '$1-kit'))
}
// Only ids a site can wear count.
const style = readFileSync('lib/theme/site-style.ts', 'utf8')
const siteIds = new Set([...(style.match(/export type SiteThemeId = ([^\n]+)/)?.[1] ?? '').matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1]))
const themed = readFileSync('lib/crm/contact-ack-themed.ts', 'utf8')
const kitsPath = 'lib/crm/contact-ack-kits.ts'
const kits = existsSync(kitsPath) ? readFileSync(kitsPath, 'utf8') : ''
if (!kits) bad.push('there is no per-theme letter map (lib/crm/contact-ack-kits.ts)')
if (!/KIT_CONTACT_ACKS\[style\.theme\]/.test(themed)) bad.push('the contact receipt never reads the per-theme letter map')
const mapBody = kits.match(/export const KIT_CONTACT_ACKS[^=]*= \{([\s\S]*?)\n\}/)?.[1] ?? ''
const mapped = new Set([...mapBody.matchAll(/^\s+'?([a-z0-9-]+)'?[,:]/gm)].map((m) => m[1]))
const unmapped = []
for (const t of [...themes].sort()) {
  if (!siteIds.has(t)) continue
  if (LEFT_OUT[t]) continue
  if (mapped.has(t) || themed.includes(`style.theme === '${t}'`)) continue
  unmapped.push(t)
}
if (unmapped.length) bad.push(`themes with a letter builder whose contact receipt is still the platform note: ${unmapped.join(', ')}`)
if (!/mayWearTheme\(style\.theme, input\.slug\)/.test(themed)) bad.push('the mapped letters skip the private-theme check')
if (bad.length) {
  console.error('LIVE-4897: ' + bad.join(' | '))
  process.exit(1)
}
console.log(`LIVE-4897: ${themes.size - Object.keys(LEFT_OUT).length} site themes with a letter builder dress the contact receipt in their own letter (left out: ${Object.keys(LEFT_OUT).join(', ')})`)
