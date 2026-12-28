// LIVE-4930 (PROG-E6): the website Layers had no keyboard way to cross sections. Alt and Up or Down stopped at the first or last
// place of a block's column (nudgeBlock clamps), where the Space page builder rail already carries it on (LIVE-4630). Passes once
// the rail plans the crossing in lib/sites/editor/layer-focus.ts and the shell's Layers key handler uses it before nudging.
import assert from 'node:assert/strict'
import fs from 'node:fs'

const focus = fs.readFileSync('lib/sites/editor/layer-focus.ts', 'utf8')
const shell = fs.readFileSync('components/sites/editor/shell.tsx', 'utf8')
assert.match(focus, /export function layerSectionTarget\(/, 'layer-focus.ts plans no move across sections')
const handler = shell.slice(shell.indexOf('function onLayersKey'), shell.indexOf('function onLayersKey') + 1500)
assert.match(handler, /layerSectionTarget\(outline, id, plan\.direction\)/, 'the Layers key handler never asks for a move across sections')
assert.ok(handler.indexOf('layerSectionTarget') < handler.indexOf('nudgeBlock'), 'the crossing is not tried before the in-column nudge')
console.log('LIVE-4930: Alt and Up or Down crosses sections in the website Layers')
