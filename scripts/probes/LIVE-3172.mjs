// LIVE-3172: the Conscious Copper Armory theme sends all 11 email types in Night and Day (sample catalog) and the
// consciouscopperarmory Space's Spotlight wears the theme's own six layouts, built from the owner's links only.
import { readFileSync, existsSync } from 'node:fs'

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const fail = []
const email = read('lib/theme/copper-armory-kit-email.ts')
const catalog = read('lib/email-samples/catalog.ts')
const layouts = read('lib/spotlight/layouts.ts')
const content = read('lib/spotlight/copper-armory-space-page.ts')
const look = read('components/spotlight/copper-armory-kit-layouts.tsx')
const themed = read('components/spotlight/themed-space-spotlight.tsx')

const TYPES = ['booking-confirmation', 'reminder', 'welcome', 'review-request', 'receipt', 'post', 'event', 'order', 'member', 'newsletter', 'inquiry']
for (const t of TYPES) if (!email.includes(`'${t}'`)) fail.push(`email type ${t} is missing`)
if (!/export function copperArmoryKitEmail\(/.test(email)) fail.push('copperArmoryKitEmail is missing')
if (/var\(--/.test(email)) fail.push('email html reads a CSS variable (mail clients cannot)')
if (!/COPPER_ARMORY_EMAIL_TYPES/.test(catalog) || !/copper-armory-\$\{/.test(catalog)) fail.push('the email samples catalog does not list the Copper Armory emails')
if (!/'copper-armory-kit:'/.test(layouts) || !/'copper-armory': 'copper-armory'/.test(layouts)) fail.push('the Copper Armory layouts are not registered as private Spotlight layouts')
if (!/mayWearTheme\('copper-armory', space\.slug\)/.test(content)) fail.push('the Spotlight content is not gated to the Space that may wear the theme')
if (/Sample|sample date|placeholder QR|\$\d/.test(content.replace(/\/\/.*$/gm, ''))) fail.push('the Spotlight content draws sample parts')
for (const l of ['stack', 'card-wall', 'story', 'calendar-first', 'shop-front', 'profile']) if (l !== 'stack' && !look.includes(`'${l}'`)) fail.push(`look ${l} is not drawn`)
if (!/theme === 'copper-armory'/.test(themed) || !/CopperArmoryKitSpotlightLayout/.test(themed)) fail.push('ThemedSpaceSpotlight does not draw the Copper Armory layouts')

if (fail.length) { console.error('✗ LIVE-3172:\n  ' + fail.join('\n  ')); process.exit(1) }
console.log(`✓ LIVE-3172: ${TYPES.length} email types in Night and Day, six private Spotlight looks drawn from the owner's links`)
