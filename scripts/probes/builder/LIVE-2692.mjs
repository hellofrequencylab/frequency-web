// LIVE-2692 probe (Layers per element for the last block families, LIVE-2600 phase 1 + 2): the profile, roles (and role-*),
// Free Human calendar and year wheel, circles and dynamic blocks are held by the element-names gate, so every block names one
// layout root and its elements once each, and the Layers rail, canvas and inspector can link each element both ways.
// Fails on main: the gate does not know these families. Passes once the gate renders them all and every block passes.
import { spawnSync } from 'node:child_process'
const families = ['profile', 'roles', 'free-human-calendar', 'free-human-wheel', 'circles', 'dynamic']
const run = spawnSync(process.execPath, ['scripts/check-element-names.mjs', ...families], { encoding: 'utf8' })
if (run.status !== 0) {
  console.error(`LIVE-2692: the element-names gate does not pass for ${families.join(', ')}\n${(run.stderr || run.stdout).slice(-1500)}`)
  process.exit(1)
}
console.log(`LIVE-2692: ${families.join(', ')} name their elements, so Layers links each one to the canvas and the inspector`)
