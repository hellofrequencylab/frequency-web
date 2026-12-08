// LIVE-3231: the Travel website block family is built from the owner's design export: the kit sheet (ui_kits/site/travel.css and
// modern.css, ported by script) loads after the tokens, all 37 blocks of frequency/travel-presentation.json are registered in the
// editor under the Travel theme, every one draws one layout root with every element named, the function list names real blocks,
// and no block types a price or ships a sample label.
import { readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const fail = []
const kit = read('components/sites/travel-kit-css.ts')
const skin = read('components/sites/travel-css.ts')
const blocks = read('components/page-editor/blocks/travel.tsx') + read('components/page-editor/blocks/travel-more.tsx')
const parts = read('components/page-editor/blocks/travel-parts.tsx')
const functions = read('lib/sites/travel-functions.ts')
const config = read('lib/page-editor/config.tsx')
const scope = read('lib/page-editor/palette-scope.ts')

const FAMILY = ['TravelHeader', 'TravelPageHead', 'TravelFooter', 'TravelBookBar', 'Travel404', 'TravelHero', 'TravelPerks', 'TravelStatement', 'TravelStory', 'TravelSteps', 'TravelTripFeature', 'TravelTrips', 'TravelPastTrips', 'TravelPlaces', 'TravelItinerary', 'TravelIncluded', 'TravelRooms', 'TravelBeforeYouGo', 'TravelFirstDay', 'TravelGettingThere', 'TravelArrival', 'TravelHosts', 'TravelPartners', 'TravelGroup', 'TravelPostcards', 'TravelGallery', 'TravelCall', 'TravelAsk', 'TravelFaq', 'TravelBusiness', 'TravelLetter', 'TravelJournal', 'TravelPrep', 'TravelAlumni', 'TravelGift', 'TravelShop', 'TravelClose']

// The kit sheet: the export's rules under the theme marker, loaded last.
const rules = (kit.match(/\[data-house-theme="travel"\] \.tv-[a-z0-9_-]+/g) ?? []).length
if (rules < 600) fail.push(`the kit sheet holds ${rules} .tv- rules under the theme marker; the export's two layers hold far more`)
for (const cls of ['.tv-wrap{', '.tv-poster--ticket', '.tv-envelope', '.tv-holdnote', '.tv-footer__mark']) if (!kit.includes(cls)) fail.push(`${cls} is missing from the kit sheet`)
if (!kit.includes('--tv-photo-scrim')) fail.push('the photo scrim was dropped from the kit sheet')
if (!kit.includes('prefers-reduced-motion')) fail.push('the kit sheet does not still motion for a reduced-motion reader')
if (/:root\s*[,{]/.test(kit) || /(^|[^-\w])\.tv[\s{,.[:]/.test(kit)) fail.push('the kit sheet leaks through :root or the export root class')
if (/\$\{TRAVEL_KIT_CSS\}`\s*$/m.test(skin) === false) fail.push('the kit sheet does not load last in TRAVEL_CSS (tokens, then the kit)')

// The family: every block of the export, registered once, offered to the Travel theme only.
for (const type of FAMILY) if (!new RegExp(`^  ${type}: block\\(`, 'm').test(blocks)) fail.push(`${type} is not registered`)
const registered = (blocks.match(/^  Travel[A-Za-z0-9]+: block\(/gm) ?? []).length
if (registered !== FAMILY.length) fail.push(`expected ${FAMILY.length} Travel blocks; found ${registered}`)
if (!config.includes('...travelBlocks,') || !/travel: \{\s*title: 'Travel sections',\s*components: Object\.keys\(travelBlocks\)/.test(config)) fail.push('the editor config does not register the family and its palette group')
if (!/travel: 'Travel'/.test(scope) || !/'newWorld', 'travel'/.test(scope)) fail.push('the palette does not scope the family to the Travel theme on a website')

// Prices come from rows; a sample label never ships.
if (/\$\d{2}/.test(blocks + parts) || /['"`>]\$\d/.test(blocks + parts)) fail.push('a price is typed in the block family')
if (/sample/i.test((blocks + parts).replace(/^\s*(\/\/|\*|\/\*).*$/gm, ''))) fail.push('a sample label ships in the block family')
if (/—/.test(blocks + parts + functions)) fail.push('an em dash in the family')

// The function list names real blocks.
const site = [...functions.matchAll(/site: \[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/'([A-Za-z0-9]+)(?::[a-z-]+)?'/g)].map((x) => x[1]))
if (site.length < 20) fail.push('the function list names too few website blocks')
for (const type of site) if (!FAMILY.includes(type)) fail.push(`a function draws ${type}, which is not a Travel block`)

// The consequence: each block renders in every layout, with one layout root and every element named.
if (fail.length === 0) {
  try {
    const out = execFileSync(process.execPath, ['scripts/check-element-names.mjs', 'travel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    if (!out.includes(`${FAMILY.length} block(s) in travel`)) fail.push(`check:element-names did not hold all ${FAMILY.length} blocks: ${out.trim()}`)
  } catch (error) {
    fail.push(`check:element-names fails for travel: ${String(error.stdout || error.stderr || error.message).trim().split('\n').slice(0, 4).join(' | ')}`)
  }
}

if (fail.length) {
  console.error(fail.map((f) => `✗ ${f}`).join('\n'))
  process.exit(1)
}
console.log(`✓ LIVE-3231: the Travel kit sheet (${rules} rules) loads after the tokens; ${FAMILY.length} blocks registered for the Travel theme, each rendering with its elements named; no typed price, no sample label`)
