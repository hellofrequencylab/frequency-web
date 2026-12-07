// LIVE-3140: the website editor's first draft keeps the live site's hero (pill, header button, steps link),
// so pressing Publish never drops it. Fails on main: seedWebsiteHome takes no live header button and seeds
// the hero's buttons only from a stored siteHero, which a new Space never has.
import { readFileSync } from 'node:fs'
const seed = readFileSync('lib/sites/editor/seed.ts', 'utf8')
const page = readFileSync('components/sites/editor/editor-page.tsx', 'utf8')
const fails = []
if (!/export function seedWebsiteHome\(space: Space, fallback: Data, live: LiveHeroButtons/.test(seed)) fails.push('seedWebsiteHome takes no live hero buttons')
if (!/live\.cta/.test(seed)) fails.push('the header button is not seeded as the hero primary button')
if (!/anchor: STEPS_ANCHOR/.test(seed) || !/#\$\{STEPS_ANCHOR\}/.test(seed)) fails.push('the steps link and its anchor are not seeded')
if (!/seedWebsiteHome\(space, doc, \{ cta: chrome\.cta \}\)/.test(page)) fails.push('the editor does not pass the live header button')
if (fails.length) { console.error('LIVE-3140: ' + fails.join('; ')); process.exit(1) }
console.log('LIVE-3140: the website editor first draft keeps the live hero')
