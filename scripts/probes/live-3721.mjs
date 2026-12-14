// LIVE-3721: each teammate's full profile draws a real birth chart wheel and Human Design bodygraph.
// Consequence measured, from the tree:
//   1. the person page renders the wheel and the bodygraph from that person's stored sky;
//   2. the wheel geometry runs the real way round (Rising left, counterclockwise) and only draws tight aspects
//      until a planet is tapped; the bodygraph places all 64 gates in their standard centers;
//   3. both drawings use theme tokens, never hex, and say in plain words what a tapped part means at work.
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const page = read('app/(main)/admin/team/person/[id]/page.tsx')
if (!/<BirthWheel /.test(page) || !/<Bodygraph /.test(page) || !/wheelArt\(astro\.sky\)/.test(page)) fail.push('person page draws no charts')
const art = read('lib/team/chart-art.ts')
if (!/180 \+ \(l - asc\)/.test(art)) fail.push('wheel is not Rising-left counterclockwise')
if (!/TIGHT_ORB = 4/.test(art) || !/BODY_AT_WORK/.test(art) || !/CENTER_AT_WORK/.test(art)) fail.push('chart art lacks tight-aspect filter or plain meanings')
const wheel = read('components/team/birth-wheel.tsx')
const body = read('components/team/bodygraph.tsx')
if (!/a\.tight/.test(wheel) || !/atWork/.test(wheel)) fail.push('wheel does not filter to tight aspects or explain a tapped planet')
if (!/meaning/.test(body)) fail.push('bodygraph does not explain a tapped center')
for (const [p, s] of [['birth-wheel', wheel], ['bodygraph', body]]) if (/#[0-9a-fA-F]{3,6}\b/.test(s)) fail.push(`${p} hardcodes hex`)
if (!/GATE_SPOTS\.size\)\.toBe\(64\)/.test(read('lib/team/chart-art.test.ts'))) fail.push('no test that all 64 gates are placed')
if (fail.length) {
  console.error(`LIVE-3721: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: teammate profiles draw a real wheel and bodygraph')
