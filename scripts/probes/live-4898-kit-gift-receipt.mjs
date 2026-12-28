// LIVE-4898: a donor's gift receipt wears the Space's website theme letter for every theme that has a letter builder in
// lib/theme, and a Space with no mapped theme keeps the platform receipt. Fails when a site theme id with a letter file is
// not mapped in lib/billing/kit-gift-receipt.ts (unless named in LEFT_OUT with its reason), when the donor receipt
// (lib/billing/donation-receipt.ts) never reaches the map, when the private-theme check is skipped, or when the platform
// receipt is no longer the fallback in lib/billing/receipt-email.ts.
import { existsSync, readdirSync, readFileSync } from 'node:fs'

// Letter files whose name is not the site theme id they belong to.
const FILE_THEME = { 'nocturne-kit-email.ts': ['midnight'], 'free-human-email.ts': ['free-human'], 'hearts-on-fire-kit-email.ts': ['hearts-on-fire'] }
// Themes with a letter file whose gift receipt does not wear it yet, and why.
const LEFT_OUT = { 'new-world': 'its contact receipt waits on an owner call (LIVE-4897), so its gift receipt waits with it' }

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
const style = readFileSync('lib/theme/site-style.ts', 'utf8')
const siteIds = new Set([...(style.match(/export type SiteThemeId = ([^\n]+)/)?.[1] ?? '').matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1]))

const mapPath = 'lib/billing/kit-gift-receipt.ts'
const map = existsSync(mapPath) ? readFileSync(mapPath, 'utf8') : ''
if (!map) bad.push('there is no per-theme gift receipt map (lib/billing/kit-gift-receipt.ts)')
const body = map.match(/export const KIT_GIFT_RECEIPTS[^=]*= \{([\s\S]*?)\n\}/)?.[1] ?? ''
const mapped = new Set([...body.matchAll(/^\s+'?([a-z0-9-]+)'?[,:]/gm)].map((m) => m[1]))
const unmapped = [...themes].sort().filter((t) => siteIds.has(t) && !LEFT_OUT[t] && !mapped.has(t))
if (unmapped.length) bad.push(`themes with a letter builder whose gift receipt is still the platform receipt: ${unmapped.join(', ')}`)
if (map && !/mayWearTheme\(style\.theme, input\.slug\)/.test(map)) bad.push('the gift receipt letters skip the private-theme check')

const donation = readFileSync('lib/billing/donation-receipt.ts', 'utf8')
if (!/kitGiftReceipt\(/.test(donation) || !/\bthemed,/.test(donation)) bad.push('the donor receipt never reaches the theme letter map')
const seam = readFileSync('lib/billing/receipt-email.ts', 'utf8')
if (!/themed \? themed\.html : await receiptHtml\(opts\.content\)/.test(seam)) bad.push('the platform receipt is no longer the fallback for a Space with no mapped theme')
if (!existsSync('lib/billing/kit-gift-receipt.test.ts')) bad.push('the gift receipt letters have no unit test')

if (bad.length) {
  console.error('LIVE-4898: ' + bad.join(' | '))
  process.exit(1)
}
console.log(`LIVE-4898: ${mapped.size} site themes dress the donor's gift receipt in their own letter (left out: ${Object.keys(LEFT_OUT).join(', ')})`)
