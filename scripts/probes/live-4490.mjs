// LIVE-4490: Alloy is the owner's own Alloy design system, the forge at night (owner 2026-12-16: "Overwrite the current Alloy theme
// in the Theme Kit with this one"), in place of the alchemist's study of LIVE-4436. Dark only, its own component kit, one metal of
// four per site, its own faces and art, its sales pages in the starter site, and no word or picture of the study left. It also
// carries the checks of LIVE-4290, 4291, 4293, 4436 and 4438 that still hold, because those rows named the study's parts.
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fails = []
const need = (ok, words) => { if (!ok) fails.push(words) }
const METALS = ['gold', 'silver', 'black-gold', 'rose-gold']

// Registered, public, whole (LIVE-4290, 4293).
const style = read('lib/theme/site-style.ts')
need(/\| 'alloy'/.test(style) && /id: 'alloy',/.test(style), 'Alloy is not a registered site theme')
need(/id: 'alloy', editor: 'Alloy'/.test(read('lib/theme/mega-theme.ts')), 'Alloy is not a Mega Theme')
need(/theme === 'alloy'/.test(read('components/sites/site-skin-css.ts')), 'the editor canvas has no Alloy skin')
need(JSON.parse(read('lib/theme/block-contract-map.json') || '{"themes":{}}').themes.alloy, 'no core token map for Alloy')
need(!read('lib/theme/exclusive-sale.ts').includes("'alloy'"), 'Alloy is on the Own This Theme list')

// Dark only, four metals.
const alloy = read('lib/theme/alloy.ts')
need(/export type AlloyMetalId = 'gold' \| 'silver' \| 'black-gold' \| 'rose-gold'/.test(alloy), 'the metal dial is not the four metals')
need(/copper: 'gold'[^\n]*brass: 'silver'[^\n]*steel: 'black-gold'/.test(alloy), 'the retired metals do not map onto the new ones')
need(!/data-ca-mode="day"|dayRamp/.test(alloy), 'the theme still draws a Day')
const schema = JSON.parse(read('lib/themes/editor-schema2.json') || '{}').alloy
need(schema?.dials?.register === 'fixed', 'the editor still offers a Day register')
need((schema?.looks ?? []).length >= 3 && METALS.every((m) => schema.looks.some((l) => l.dials.accent === m)), 'the editor has no Look per metal')
const contract = JSON.parse(read('lib/sites/editor/theme-contract.json') || '{"themes":{}}').themes.Alloy
need(METALS.every((m) => contract?.accents?.[m]) && !contract?.accents?.copper, 'the editor contract does not offer the four metals')

// Its own kit, faces and art.
const kitUsers = ['components/sites/alloy-site.tsx', 'components/spotlight/alloy-kit-layouts.tsx']
for (const f of kitUsers) need(/alloy-kit'/.test(read(f)) && !/copper-armory-kit/.test(read(f)), `${f} still draws with the copper kit`)
const fonts = read('components/sites/alloy-fonts.ts')
need(/Cinzel_Decorative/.test(fonts) && /Spectral/.test(fonts) && !/EB_Garamond/.test(fonts), 'Alloy does not set its own faces')
for (const f of ['textures/workshop.webp', 'textures/iron.webp', 'sigil.svg', 'samples/candles.webp']) need(existsSync(`public/sites/alloy/${f}`), `no ${f}`)
for (const m of METALS) need(existsSync(`public/sites/alloy/icons/${m}.webp`), `no ${m} icons`)
need(!existsSync('public/sites/alloy/textures/study.svg'), 'the study art is still shipped')
const email = read('lib/theme/alloy-kit-email.ts')
need(/ALLOY_EMAIL_TYPES/.test(email) && !/parchment|'day'/i.test(email), 'the emails still have a Day')

// The sales pages a maker starts with.
const kit = read('lib/sites/kits/alloy-site.ts')
for (const slug of ['shop', 'launch', 'gift-cards', 'services', 'program', 'membership', 'give']) need(kit.includes(`slug: '${slug}'`), `the starter site has no ${slug} page`)

// The store: pictures in every metal, one dark set on the theme page, and no word of the study.
const shots = 'public/themes-index/s/themes/alloy/shots'
for (const m of METALS) for (const s of ['site', 'spot', 'email']) for (const ext of ['webp', 'sm.webp']) need(existsSync(`${shots}/${m}-${s}.${ext}`), `no ${m}-${s}.${ext}`)
need(readdirSync('public/brand/theme-pages/alloy').join() === 'email.jpg,site.jpg,spacedesk.jpg,spot.jpg', 'the theme page pictures are not the one dark set')
const card = /\{id:'alloy'[^\n]*/.exec(read('components/frequency/site/pages/themes/kit-showcase/data.ts'))?.[0] ?? ''
need(card.includes('modes:1') && METALS.every((m) => card.includes(`id:'${m}'`)), 'the /themes card is not the dark theme in four metals')
const slice = (f, from, to) => { const t = read(f), i = t.indexOf(from); return i < 0 ? '' : t.slice(i, t.indexOf(to, i)) }
const words = {
  'the theme page': slice('lib/themes/theme-feature-data.ts', "  alloy: {\n    id: 'alloy'", '\n  },'),
  'the library entry': slice('lib/themes/library.ts', "id: 'alloy',", '\n  },'),
  'the manifest': read('lib/themes/manifests/alloy.manifest.json'),
  'the help line': /- \*\*Alloy\*\*[^\n]*/.exec(read('content/help/spaces/themes.md'))?.[0] ?? '',
  'the /themes card': card,
}
for (const [where, t] of Object.entries(words)) need(t && !/stud(y|ies)\b|parchment|vellum|alchemist/i.test(t), `${where} still describes the study`)

if (fails.length) {
  console.error('LIVE-4490 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log("LIVE-4490: Alloy is the owner's forge at night: dark only, its own kit, one of four metals per site, with its sales pages")
