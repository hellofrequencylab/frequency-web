// LIVE-3124: the private Daniel site preview should track the supplied seven-page demo.
import { existsSync, readFileSync } from 'node:fs'

const read = (path) => readFileSync(path, 'utf8')
const failures = []
const preview = read('components/sites/editor/daniel-tyack-site-preview.tsx')
const css = read('components/sites/editor/daniel-tyack-site-preview.module.css')
const test = read('components/sites/editor/canvas.render.test.tsx')
const themeTokens = read('lib/theme/daniel-tyack.ts')
const editor = read('components/sites/editor/canvas.tsx')
const state = read('lib/sites/editor/state.ts')
const assets = 'public/brand/daniel-tyack-site'

const pages = [
  ["home", "Home"], ["frequency", "Frequency"], ["healer", "Healer"],
  ["maker", "Maker"], ["press", "Media"], ["about", "About"], ["contact", "Contact"],
]
for (const [id, label] of pages) {
  if (!preview.includes(`id: '${id}', label: '${label}'`)) failures.push(`page missing from private preview: ${label}`)
}

const homeSections = [
  'home-hero', 'marquee', 'story', 'parts', 'snapshots', 'frequency-band',
  'gatherings', 'healer-feature', 'maker-feature', 'media-feature', 'voices', 'closer',
]
const homeBody = preview.slice(preview.indexOf('function Home({'), preview.indexOf('function PrintRule('))
let prior = -1
for (const section of homeSections) {
  const marker = section === 'marquee' ? '<Marquee />' : section === 'gatherings' ? '<SampleGatherings go={go} />' : `data-demo-section="${section}"`
  const index = homeBody.indexOf(marker)
  if (index < 0) failures.push(`home composition section missing: ${section}`)
  else if (index <= prior) failures.push(`home composition order is wrong at: ${section}`)
  else prior = index
}
if (!preview.includes('data-home-snapshot={name}') || !preview.includes('data-work-door={part.id}')) failures.push('home snapshot or four-work-door coverage is missing')
if (!test.includes('button[data-work-door] img[src*="/photos/"]')) failures.push('work-door thumbnail regression assertion is missing')

for (const name of [
  'skate-kickflip.jpg', 'beach-dance.jpg', 'chickens.jpg', 'skate-sunset.jpg', 'guitar-acoustic.jpg',
  'headshot.jpg', 'skate-selfie.jpg', 'circle-wide.jpg', 'meditating.jpg', 'skate-curb.jpg',
  'guitar-electric.jpg', 'practice-standing.jpg', 'market.jpg',
]) if (!existsSync(`${assets}/photos/${name}`)) failures.push(`demo photo asset missing: ${name}`)

for (const required of [
  'No event names, dates, places or availability are published until Daniel supplies the live calendar.',
  'Signup connection needed', 'portfolio facts', 'testimonial', 'Contact connection needed',
]) if (!preview.includes(required)) failures.push(`visible draft-only state missing: ${required}`)
if (/const SAMPLE_EVENTS\s*=|day:\s*'\d{1,2}'|status:\s*'(?:few|open|full)'/.test(preview)) failures.push('unverified sample event dates or availability are being presented as live data')
if (!preview.includes('disabled placeholder="Name"') || !preview.includes('disabled placeholder="Email"') || !preview.includes('never sends or stores a message')) failures.push('contact form is not visibly fail-closed')
if (!preview.includes('disabled>Count me in') || !preview.includes('no data is sent')) failures.push('newsletter signup is not visibly inactive')
if (/fetch\s*\(|XMLHttpRequest|navigator\.sendBeacon|window\.location\s*=/.test(preview)) failures.push('preview contains an external submission or navigation side effect')

const declaredTokens = new Set([...themeTokens.matchAll(/"(--dt-[a-z0-9-]+)"/g)].map((match) => match[1]))
const usedTokens = new Set([...css.matchAll(/var\((--dt-[a-z0-9-]+)/g)].map((match) => match[1]))
for (const token of usedTokens) if (!declaredTokens.has(token)) failures.push(`preview uses an undeclared Daniel token: ${token}`)
for (const width of ['1100px', '900px', '640px']) if (!css.includes(`@media(max-width:${width})`)) failures.push(`responsive composition breakpoint missing: ${width}`)
for (const rule of ['clamp(76px,19vw,240px)', 'clamp(72px,19vw,190px)', 'clamp(52px,16vw,100px)']) if (!css.includes(rule)) failures.push(`Frequency wordmark fit rule missing: ${rule}`)
if (!css.includes('@media(min-width:1101px)') || !css.includes('grid-template-columns:auto auto minmax(0,1fr) minmax(88px,112px) auto') || !css.includes('opacity:1;pointer-events:none;transform:rotate(2deg)')) failures.push('desktop door thumbnails do not reserve a visible, non-overlapping column')
if (!css.includes('prefers-reduced-motion:reduce') || !css.includes('@keyframes dt-spin') || !css.includes('@keyframes dt-marquee')) failures.push('motion or reduced-motion behavior is incomplete')
for (const oldClass of ['.eventList', '.snapshotPhotos', '.workPlaceholder', '.placeholderSection']) if (css.includes(oldClass)) failures.push(`superseded preview CSS remains: ${oldClass}`)

if (!test.includes('renders the seven-page Daniel site instead of legacy page data only in the private preview')) failures.push('private seven-page editor regression test is missing')
if (!test.includes('data-demo-section') || !test.includes('[data-demo-contact]') || !test.includes('never sends or stores a message')) failures.push('rendered composition, contact, or privacy regression assertions are missing')
if (!editor.includes("danielTyackPreview && theme === 'DanielTyack'")) failures.push('Daniel rendering is no longer behind its private editor gate')
if (/DanielTyack/.test(state.match(/WEBSITE_THEMES_LIVE[^\n]*/)?.[0] ?? '')) failures.push('private Daniel theme entered the public live-theme allowlist')

if (failures.length) {
  console.error(failures.map((failure) => `✗ ${failure}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3124: seven-page composition, supplied image mapping, token coverage, responsive/motion rules, inactive contact actions, and private-theme gate')
