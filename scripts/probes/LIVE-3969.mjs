// LIVE-3969 probe: the project panel saves each change by itself, and its rare actions share one menu.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-3969: ${m}`); process.exit(1) }
const drawer = readFileSync('app/(main)/spaces/[slug]/settings/calendar/plan-drawer.tsx', 'utf8')

if (/Save project/.test(drawer) || /type="submit"/.test(drawer)) fail('the panel still waits for a Save button')
if (!/setTimeout\(\(\) => void persistRef\.current\(\), SAVE_PAUSE_MS\)/.test(drawer)) fail('a changed field does not save itself')
if (!/setValues\(saved\.values\)/.test(drawer) || !/setRows\(saved\.rows\)/.test(drawer)) fail('a refused save does not put the fields back')
if (!/if \(dirty && saveState !== 'saving'\) void persist\(\)/.test(drawer)) fail('closing drops what is unsaved')
if (!/role="menu"/.test(drawer) || !/role="menuitem"/.test(drawer)) fail('there is no actions menu')
for (const label of ['Run it again', 'Ask Vera', 'People and sharing', 'Archive', 'Delete forever']) {
  if (!new RegExp(`label: '${label}'`).test(drawer)) fail(`the actions menu has no "${label}"`)
}
if (!/archiveSpacePlan[(<]slug, plan\.id\)/.test(drawer) || !/data-plan-archive-undo/.test(drawer)) fail('Archive has no Undo')
if (!/publishes \? 'Before this event can publish' : 'Still to do'/.test(drawer)) fail('the publish line is not held to an event with a Pencil or in Production')
console.log('LIVE-3969: the panel saves on change, and one menu holds its actions')
