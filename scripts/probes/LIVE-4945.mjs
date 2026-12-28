// LIVE-4945: the website editor's Add panel opens on tabs (ADR-1739 L2). Fails when the tabs model is missing or stops
// naming Sections, Elements, Live data, Infographics and This theme, when the editor does not draw the "What to add"
// tabs, or when a theme's ready-made infographic sets cannot be added in one step.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const model = read('lib/sites/editor/add-panel.ts')
for (const tab of ['Sections', 'Elements', 'Live data', 'Infographics', 'This theme']) if (!model.includes(`'${tab}'`)) bad.push(`no ${tab} tab`)
if (!/presetsFor\(theme\)/.test(model)) bad.push('presets do not come from the theme packs')
const shell = read('components/sites/editor/shell.tsx')
if (!shell.includes('aria-label="What to add"')) bad.push('editor draws no Add tabs')
if (!/addPanelTabs\(config, groups\)/.test(shell)) bad.push('Add tabs are not derived from the palette')
if (!/function pickPreset\(/.test(shell) || !/onClick=\{\(\) => pickPreset\(p\)\}/.test(shell)) bad.push('ready-made sets cannot be added')
if (bad.length) {
  console.error('LIVE-4945: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4945: the Add panel opens on Sections, Elements, Live data, Infographics and This theme, with ready-made sets from the theme pack')
