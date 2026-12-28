// LIVE-4933: the Theme Kit handoff's Recording player role exists as an any-theme role block that plays one Airwaves
// recording on a Space website. Fails when the role contract, its registration, its renderer, its stylesheet chunk, its
// picker, a themed site's default layout, or the site render's server-side resolution of the picked recording is missing,
// so a website cannot quietly lose its player again.
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const json = read('lib/blocks/roles/recording.role.json')
let role = null
try { role = json ? JSON.parse(json) : null } catch { bad.push('recording.role.json does not parse') }
if (!role) bad.push('there is no Recording role contract (lib/blocks/roles/recording.role.json)')
else {
  if (role.type !== 'RoleRecording') bad.push('the Recording role is not the RoleRecording block')
  if (Object.keys(role.variants ?? {}).length < 2) bad.push('the Recording role has fewer than two layouts')
  if (role.surfaces?.email !== 'hide') bad.push('a player cannot draw in email, but the Recording role does not hide there')
  if (role.live !== false) bad.push('the Recording role reads a picked recording, not Space rows, so it must not be live')
}
if (!/recording: recording as RoleDefinition/.test(read('lib/blocks/roles/roles.ts'))) bad.push('the role registry does not hold Recording')
const blocks = read('components/page-editor/blocks/roles.tsx')
if (!/\[ROLES\.recording\.type\]: role\('recording'/.test(blocks)) bad.push('the page editor does not register the Recording block')
if (!/function RecordingBlock\(/.test(blocks)) bad.push('there is no Recording renderer')
if (!/readSiteRecording\(/.test(blocks)) bad.push('the Recording block does not read the recording the site render resolved')
if (!/RecordingBlockEmbed/.test(blocks)) bad.push('the Recording block does not fall back to the gated player island')
if (!/recordingPickerField/.test(blocks) || !/RecordingPickerControl/.test(read('lib/page-editor/recording-picker-field.tsx'))) bad.push('the Recording block has no Airwaves picker')
if (!/recording: RECORDING/.test(read('components/sites/role-blocks-css.ts'))) bad.push('the role sheet has no Recording chunk')
if (!/resolveRecordingForViewer\(id, null\)/.test(read('lib/sites/site-recordings-load.ts'))) bad.push('the site render does not resolve a picked recording as a stranger')
if (!/loadSiteRecordings\(recordingIds\)/.test(read('components/sites/site-page.tsx'))) bad.push('the site page does not load its Recording blocks\' recordings')
for (const f of readdirSync('components/sites/presentation').filter((n) => n.endsWith('.ts'))) {
  const src = read(`components/sites/presentation/${f}`)
  if (/^\s+cta: '/m.test(src) && !/^\s+recording: '/m.test(src)) bad.push(`${f} names no default layout for Recording`)
}
if (!/'recording'/.test(read('lib/builder/add.ts'))) bad.push('the builder never offers the Recording section')

if (bad.length) {
  console.error('LIVE-4933 FAIL:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-4933 ok: the Recording role is a registered any-theme block that plays a picked Airwaves recording on a website')
