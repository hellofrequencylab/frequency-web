// LIVE-3126 probe (owner 2026-12-07: "Don't ever launch a space without full blocks"). Every road that makes a Space
// ends in the launch guard, which publishes the look's General kit with blocks on every page and logs an error when a
// Space still ends without them. Also fails when a NEW road inserts a Space row without the guard.
import fs from 'node:fs'
import path from 'node:path'
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '')
const bad = []

const starter = read('lib/spaces/starter-site.ts')
if (!/export function hasFullBlocks\(/.test(starter) || !/pages\.every\(\(p\) => Array\.isArray\(p\.doc\?\.content\) && p\.doc\.content\.length > 0\)/.test(starter)) bad.push('there is no test that every page of a new Space\'s website carries blocks')
if (!/export async function ensureFullBlocks\(/.test(starter)) bad.push('there is no launch guard (ensureFullBlocks)')
if (!/log\.error\('space_launched_without_full_blocks'/.test(starter)) bad.push('a Space that ends without full blocks is not logged as an error')
if (!/applyMegaTheme\(spaceId, NEW_SPACE_THEME\)[\s\S]*?publishStarterSite\(spaceId, NEW_SPACE_THEME\)/.test(starter)) bad.push('a picked look with no starter kit leaves the Space empty instead of the house default')

// createSpace: the guard runs for every Space, after (outside) the picked / not-picked branches.
const provision = read('lib/spaces/provision.ts')
const call = provision.indexOf('await ensureFullBlocks(spaceId, isMegaThemeId(input.theme) ? input.theme : NEW_SPACE_THEME)')
const welcome = provision.indexOf("could not add the Theme Kit welcome')")
const landing = provision.indexOf('redirect(postCreateLanding(type, slug))')
if (call < 0) bad.push('createSpace does not hold every new Space (picked look or not) to the launch guard')
else if (!(welcome > 0 && call > welcome && call < landing)) bad.push('createSpace runs the launch guard inside a theme branch, so some Spaces skip it')
const branch = provision.slice(provision.indexOf('if (!isMegaThemeId(input.theme)) {'), welcome)
if (/publishStarterSite\(/.test(branch)) bad.push('createSpace still publishes the starter site only for a picked look')

if (!/await ensureFullBlocks\(siteId, NEW_SPACE_THEME\)/.test(read('lib/collective/client-sites-actions.ts'))) bad.push('a Network client site launches without its full blocks')
if (!/applyWebsite[\s\S]*?await ensureFullBlocks\(space\.id, kit\)/.test(read('lib/feature-builder/apply.ts'))) bad.push('the website builder on an existing Space is not held to the launch guard')

// No other road may insert a Space row without the guard. The importer seeds operator demo Spaces whose Site stays an
// unpublished draft by design (lib/importer/materialize.ts, §9b), so it is the one named exception.
const EXEMPT = new Set(['lib/importer/materialize.ts'])
const insert = /(?:from\(['"]spaces['"]\)|spacesTable\(\)|adminFrom\(['"]spaces['"]\))\s*\.insert\(/
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name)
  if (e.isDirectory()) return e.name === 'node_modules' || e.name.startsWith('.') ? [] : walk(p)
  return /\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : []
})
for (const file of ['lib', 'app'].flatMap(walk)) {
  const rel = file.split(path.sep).join('/')
  if (EXEMPT.has(rel)) continue
  const src = read(file)
  if (insert.test(src) && !/ensureFullBlocks\(/.test(src)) bad.push(`${rel} inserts a Space without the launch guard`)
}

if (bad.length) { console.error('LIVE-3126:\n  ' + bad.join('\n  ')); process.exit(1) }
console.log('LIVE-3126: every road that makes a Space launches it with the full block set')
