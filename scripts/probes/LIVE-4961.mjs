// LIVE-4961: the member and admin rooms are near-white (owner 2026-12-28: "get rid of all the old dawn colors.
// There's a tan / canvas behind the main area when that should be closer to white"). The Commons sand and linen
// ramp, the cream glass and the brown-cast shadows turn cool near-white on the member skin wrapper; the light
// texture is the sky / aqua / seaglass wash, orbs and auras, with no peach haze or orchid orb left.
// Run: node scripts/probes/LIVE-4961.mjs
import fs from 'node:fs'

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '')
const css = strip(fs.readFileSync('app/themes/frequency.css', 'utf8'))
const bad = []
const SKIN = ':root[data-design="frequency"]:not(.dark) [data-skin]:not('
const blocks = css.split('}').filter((b) => b.trim().startsWith(SKIN) || b.includes('\n' + SKIN))
const room = blocks.find((b) => /--fq-sand-50:/.test(b)) ?? ''
const want = {
  '--fq-sand-50': '#FBFCFD',
  '--fq-sand-100': '#F2F5F8',
  '--fq-sand-200': '#E4EAEF',
  '--fq-linen': '#FFFFFF',
  '--fq-haze': '#DCEBF8',
}
for (const [k, v] of Object.entries(want)) if (!new RegExp(`${k}:\\s*${v};`).test(room)) bad.push(`${k} is not ${v} on the member skin wrapper`)
if (!/--fq-bg-canvas:\s*var\(--fq-sand-50\)/.test(room)) bad.push('the member canvas does not follow the near-white sand-50')
if (!/--fq-glass-panel:\s*linear-gradient\(150deg, rgba\(255, 255, 255, \.9\)/.test(room)) bad.push('the glass panel is still cream')
if (/rgba\(2(38|55), ?(193|252|248)/.test(room)) bad.push('a cream or orchid literal is left in the near-white room')
if (!/\[data-kit="members"\] \.ph\s*\{\s*background-color:\s*var\(--fq-bg-sunken\)/.test(css)) bad.push('the members photo placeholder is still the export tan')
if (/:root\[data-design="frequency"\]\s*\{[^}]*--fq-sand-50:\s*#FBFCFD/.test(css)) bad.push('the near-white ramp leaked onto :root (Space websites)')
if (bad.length) {
  console.error('LIVE-4961 FAIL\n - ' + bad.join('\n - '))
  process.exit(1)
}
console.log('LIVE-4961 ok: member and admin rooms are near-white with cool glass, the tan ramp is gone')
