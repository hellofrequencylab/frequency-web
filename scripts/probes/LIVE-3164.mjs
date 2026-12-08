// LIVE-3164: Jack's own four-page site (Home, About, Frozen Water, Contact) ships as a page kit for the private Jack Up the Vibe theme,
// on the shared role blocks, with the parts the design draws (hero facts, session cards, story portrait, caption and note) and every photo.
import { readFileSync, existsSync } from 'node:fs'

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const failures = []
const kit = read('lib/sites/kits/jack-up-the-vibe-site.ts')
const registry = read('lib/sites/kits/registry.ts')
const roles = read('components/page-editor/blocks/roles.tsx')
const base = read('components/sites/role-blocks-css.ts')
const skin = read('components/sites/jack-up-the-vibe-css.ts')

if (!/id: 'jack-up-the-vibe-site'/.test(kit) || !/theme: 'JackUpTheVibe'/.test(kit)) failures.push('no page kit for the theme')
for (const slug of ['home', 'about', 'frozen-water', 'ask']) if (!new RegExp(`slug: '${slug}'`).test(kit)) failures.push(`the kit has no ${slug} page`)
if (!/LOADERS\['jack-up-the-vibe-site'\]/.test(registry)) failures.push('the kit is not registered')
if (!/data-part="facts"/.test(roles) || !/data-part="points"/.test(roles) || !/data-part="portrait"/.test(roles) || !/data-part="caption"/.test(roles)) failures.push('the role blocks lack hero facts, session points, the story portrait or its caption')
if (!/\[data-part="facts"\]/.test(base) || !/\[data-part="foot"\]/.test(base)) failures.push('the base role sheet does not draw the new parts')
if (!/--juv-n/.test(skin)) failures.push('the section numbers still reset in every section')
for (const photo of ['frozen-water-apparatus', 'frozen-water-control-1', 'frozen-water-control-2', 'frozen-water-before-session', 'frozen-water-after-session', 'jack-portrait-round', 'tuning-forks-in-canvas-roll-wide'])
  if (!existsSync(`public/sites/jack-up-the-vibe/photos/${photo}.webp`)) failures.push(`missing photo ${photo}`)
if (failures.length) {
  console.error(failures.map((failure) => `✗ ${failure}`).join('\n'))
  process.exit(1)
}
console.log("✓ LIVE-3164: Jack's four-page site kit on the role blocks, with facts, session cards, story portrait/caption/note and all photos")
