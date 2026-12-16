// LIVE-4281: the Boutique theme carries the rest of Shear's kit, made public: its six Spotlight looks (with the Space's own logo
// or initial and neutral studio doors), its eleven emails (the Space's name as the wordmark, no client mark or policy), the contact
// receipt, the email sample catalog, and the website share card. Before, a Space on Boutique got the block Spotlight, plain mail
// and the generic website card.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fails = []
const CLIENT = /karma|shear|glossgenius|wixstatic|sharla|carlsbad|pio pico|karmic|suite b/i
const code = (s) => s.replace(/^\s*\/\/.*$/gm, '')
const layouts = read('components/spotlight/boutique-kit-layouts.tsx')
if (!layouts || CLIENT.test(code(layouts)) || !/btq-sp__mono/.test(layouts)) fails.push('the Boutique Spotlight looks are missing, carry client content, or draw no Space initial')
const reg = read('lib/spotlight/layouts.ts')
if (!/boutique: LAYOUT_BLURBS\.map/.test(reg) || !/boutique: 'boutique'/.test(reg) || !/'boutique-kit:'/.test(reg)) fails.push('the layout registry offers no Boutique looks to a Space, or lets a member Spotlight store one')
if (!/theme === 'boutique'[\s\S]{0,900}BoutiqueKitSpotlightLayout/.test(read('components/spotlight/themed-space-spotlight.tsx'))) fails.push('the themed Spotlight does not draw the Boutique looks')
if (!/isBoutiqueKitLayout\(theme\.layout\)/.test(read('components/spotlight/spotlight-shell.tsx'))) fails.push('a member Spotlight could draw a Boutique look')
const mail = read('lib/theme/boutique-kit-email.ts')
if (!mail || CLIENT.test(code(mail).replace(/shear-kit-email/g, ''))) fails.push('the Boutique emails are missing or carry client content')
if (!/style\.theme === 'boutique'[\s\S]{0,400}boutiqueKitEmail/.test(read('lib/crm/contact-ack-themed.ts'))) fails.push('the contact receipt is not sent in the Boutique letter')
if (!/boutique-\$\{type\}/.test(read('lib/email-samples/catalog.ts'))) fails.push('the email sample catalog has no Boutique letters')
const card = read('lib/og/boutique-site-card.tsx')
if (!card || CLIENT.test(code(card))) fails.push('the Boutique share card is missing or carries client content')
if (!/website\?\.theme === 'Boutique'[\s\S]{0,300}BoutiqueSiteCard/.test(read('app/hosted/[host]/opengraph-image/route.tsx'))) fails.push('a Boutique website does not draw its own share card')
if (!existsSync('public/sites/boutique/og/portrait.jpg')) fails.push('the share card portrait is missing')
if (!/id === 'boutique'[^\n]*\? 'day'/.test(read('lib/theme-audit/themes.ts'))) fails.push('the theme audit does not read Boutique as a day theme')

if (fails.length) {
  console.error('LIVE-4281 FAIL')
  for (const f of fails) console.error(`  ${f}`)
  process.exit(1)
}
console.log('LIVE-4281 ok: Boutique wears its own Spotlight looks, emails and share card')
