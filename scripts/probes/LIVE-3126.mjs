// LIVE-3126 probe (owner 2026-12-07): "I just want the space populating the right blocks for this task", and no website
// launches unless one is launched on purpose; "when someone launches a website, it should also have standard blocks and
// content". Every road that makes a Space seeds its own page with the blocks that fit it; Space creation never runs the
// website guard; every website launch does. Also fails when a NEW road inserts a Space row without the page guard.
import fs from 'node:fs'
import path from 'node:path'
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '')
const bad = []

// The Space page guard.
const page = read('lib/spaces/page-blocks.ts')
if (!/export function birthPageRows\(type: SpaceType, enabled: ReadonlySet<SpaceFunctionKey>\)/.test(page)) bad.push('there is no per-Space map from what it is for (type and tools) to its page blocks')
if (!/\{ id: 'booking', fn: 'availability' \}/.test(page) || !/\{ id: 'donate', types: \['nonprofit'\] \}/.test(page)) bad.push('a Space page is not born with the blocks its tools and type call for (Booking, Donate)')
if (!/export async function ensureSpacePageBlocks\(/.test(page) || !/patchSpacePreferences\(spaceId, \{ profileLayout: layout \}\)/.test(page)) bad.push('nothing seeds a new Space page layout')
if (!/if \(prefs\.profileLayout \|\| prefs\.profileLayoutDraft\) return true/.test(page)) bad.push('the page guard could write over a layout the owner already has')
if (!/log\.error\('space_launched_without_page_blocks'/.test(page)) bad.push('a Space left without its page blocks is not logged as an error')

// createSpace: page blocks for every Space, and no website from Space creation through the guard.
const provision = read('lib/spaces/provision.ts')
const call = provision.indexOf('await ensureSpacePageBlocks(spaceId)')
const landing = provision.indexOf('redirect(postCreateLanding(type, slug))')
const settled = provision.indexOf('await syncCrewSpaceEntitlements(profileId)')
if (call < 0 || !(call > settled && call < landing)) bad.push('createSpace does not seed every new Space page once its tools are settled')
if (/ensureFullBlocks\(/.test(provision)) bad.push('creating a Space launches a website through the website guard')

// Website launches go live with standard blocks.
const starter = read('lib/spaces/starter-site.ts')
if (!/pages\.every\(\(p\) => Array\.isArray\(p\.doc\?\.content\) && p\.doc\.content\.length > 0\)/.test(starter) || !/export async function ensureFullBlocks\(/.test(starter)) bad.push('there is no website guard that every page carries blocks')
if (!/applyWebsite[\s\S]*?await ensureFullBlocks\(space\.id, kit\)/.test(read('lib/feature-builder/apply.ts'))) bad.push('Launch Your Website does not go live with standard blocks')
if (!/publishWebsiteWords[\s\S]*?await ensureFullBlocks\(space\.id, readMegaTheme\(space\.preferences\)\.theme\)[\s\S]*?setWebsitePublished/.test(read('lib/launch/handoff-io.ts'))) bad.push('the launch website step goes live without standard blocks')
const client = read('lib/collective/client-sites-actions.ts')
if (!/await ensureFullBlocks\(siteId, NEW_SPACE_THEME\)/.test(client) || !/await ensureSpacePageBlocks\(siteId\)/.test(client)) bad.push('a Network client site launches without its website blocks or its page blocks')

// No other road may insert a Space row without the page guard. The importer writes its own profileLayout from the
// imported business (lib/importer/materialize.ts), so it is the one named exception.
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
  if (insert.test(src) && !/ensureSpacePageBlocks\(/.test(src)) bad.push(`${rel} inserts a Space without seeding its page blocks`)
}

if (bad.length) { console.error('LIVE-3126:\n  ' + bad.join('\n  ')); process.exit(1) }
console.log('LIVE-3126: every new Space page is born with its blocks; websites go live with standard blocks only when launched')
