// LIVE-3232: the Travel theme sends all eleven email types in Day and Night, built from the design export's
// ui_kits/email/email.js with literal colours and the Funnel stacks, drawn only from the send's facts (no sample label, no
// typed price, no sample QR drawing), and every one sits in the email samples catalog in both registers.
import { readFileSync, existsSync } from 'node:fs'

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const fail = []
const email = read('lib/theme/travel-kit-email.ts')
const code = email.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*\*[\s\S]*?\*\//g, '')
const test = read('lib/theme/travel-kit-email.test.ts')
const catalog = read('lib/email-samples/catalog.ts')

const TYPES = ['confirm', 'reminder', 'welcome', 'review', 'receipt', 'post', 'event', 'order', 'member', 'letter', 'inquiry']
if (!code.includes(`export const TRAVEL_EMAIL_TYPES = [${TYPES.map((t) => `'${t}'`).join(', ')}] as const`)) fail.push('the eleven types are not the export\'s eleven, in its order')
for (const t of TYPES) if (!code.includes(`case '${t}':`)) fail.push(`email type ${t} is not drawn`)
if (!/export function travelKitEmail\(type: TravelEmailType, mode: TravelEmailMode, brand: TravelEmailBrand, facts: TravelEmailFacts = \{\}\)/.test(code)) fail.push('travelKitEmail does not take (type, mode, brand, facts)')
if (/var\(--/.test(code)) fail.push('email html reads a CSS variable (mail clients cannot)')
// The export's two palettes, by value (email.js T.day and T.night).
for (const hex of ['#F1E7D9', '#FAF4EC', '#FFFCF7', '#221A16', '#43372F', '#6B5D53', '#E3DCCD', '#B9B6AC', '#0B5A62', '#C8402A', '#A93320', '#081C1B', '#0C2624', '#12322F', '#F4EEDF', '#D5D9CF', '#9FB3AC', '#28433F', '#5B726C', '#5FD0CC', '#FF8A6E', '#1A1410'])
  if (!code.includes(hex)) fail.push(`palette value ${hex} is missing`)
if (!code.includes(`"'Funnel Display','Helvetica Neue',Helvetica,Arial,sans-serif"`) || !code.includes(`"'Funnel Sans','Helvetica Neue',Helvetica,Arial,sans-serif"`)) fail.push('the Funnel stacks do not end in the export\'s email fallbacks')
if (/sample/i.test(code)) fail.push('a sample label ships in the kit')
if (/\$\d/.test(code)) fail.push('a price is typed in the kit')
if (/[–—]/.test(code) || /#5B3FD0/i.test(code) || /midnight/i.test(code)) fail.push('the kit carries an em dash, the violet or a banned word')
if (/TRAVEL-SAMPLE|x\*7\+y\*13/.test(code)) fail.push('the export\'s sample code or sample QR drawing ships')
if (!/TRAVEL_EMAIL_TYPES\.flatMap\(\(type\) => \(\['day', 'night'\] as const\)/.test(catalog) || !/id: `travel-\$\{type\}/.test(catalog)) fail.push('the email samples catalog does not list the Travel emails in Day and Night')
if (!/sites\/travel\/photos\//.test(catalog)) fail.push('the samples do not use the Travel photos')
if (!/TRAVEL_EMAIL_TYPES/.test(test) || !/not\.toContain\('\$'\)/.test(test)) fail.push('the kit test does not cover every type and the no-typed-price rule')

if (fail.length) { console.error('✗ LIVE-3232:\n  ' + fail.join('\n  ')); process.exit(1) }
console.log(`✓ LIVE-3232: ${TYPES.length} Travel email types in Day and Night, literal colours, facts from the send only, all in the samples catalog`)
