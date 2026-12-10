#!/usr/bin/env node
// LIVE-3380 (owner 2026-12-09: "Get the theme kit system ready to load the meld design system and templates in", then the
// export arrived: "You ready to party?"). Pins the consequence: the Meld Design System export is snapshotted file by file in
// docs/design-systems/meld (every file claimed by a rule), and its logos, illustrations and icon sprite are served from
// public/sites/meld/ byte for byte, so the theme, the Space and the Program kit can all draw the real marks.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const dir = 'docs/design-systems/meld'
const inventory = JSON.parse(readFileSync(`${dir}/inventory.json`, 'utf8'))
if (inventory.length < 200) bad.push(`the Meld snapshot holds ${inventory.length} files, not the export's 220+`)
const manifest = JSON.parse(readFileSync(`${dir}/theme.manifest.json`, 'utf8'))
if (manifest.id !== 'meld' || manifest.status !== 'hidden' || Object.keys(manifest.roles ?? {}).length !== 22) bad.push('the Meld manifest is not the design\'s hidden 22-role manifest')

const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex')
const served = [
  ['assets/Logos/', 'public/sites/meld/logos/'],
  ['assets/Illustrations/', 'public/sites/meld/illustrations/'],
]
let count = 0
for (const f of inventory) {
  const pair = served.find(([from]) => f.path.startsWith(from) && f.path.endsWith('.svg'))
  const target = pair ? pair[1] + f.path.slice(pair[0].length) : f.path === 'assets/Icons/meld-icons.svg' ? 'public/sites/meld/icons/meld-icons.svg' : null
  if (!target) continue
  count += 1
  if (!existsSync(target)) bad.push(`${target} is missing`)
  else if (sha(target) !== f.sha256) bad.push(`${target} differs from the design export`)
}
if (count < 21) bad.push(`only ${count} Meld marks are served (15 logos, 5 scenes and the icon sprite expected)`)

if (bad.length) {
  console.error(`LIVE-3380 FAIL:\n  - ${bad.join('\n  - ')}`)
  process.exit(1)
}
console.log(`LIVE-3380 ok: the Meld export is snapshotted (${inventory.length} files) and ${count} marks are served byte for byte`)
