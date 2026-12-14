// LIVE-3798: a teammate whose chart is mostly open gets a support line that says so (owner 2026-12-14: "is that
// really emily's Human Design? Sacral and Throat? Nothing else?"). Consequence measured, from the tree:
//   1. the support guide adds a plain line to Energy and rest when seven or more centers are open, citing the count;
//   2. a test pins it both ways on a made-up single-channel chart and the sample.
import { readFileSync } from 'node:fs'

const fail = []
const lib = readFileSync('lib/team/support.ts', 'utf8')
const test = readFileSync('lib/team/support.test.ts', 'utf8')
if (!/const OPEN_HEAVY = 7/.test(lib) || !/Most of their chart is open/.test(lib)) fail.push('no line for a mostly open chart')
if (!/of 9 centers open/.test(lib)) fail.push('the line does not say where it comes from')
if (!test.includes('says a mostly open chart soaks up the room')) fail.push('no test pins it')
if (fail.length) {
  console.error(`LIVE-3798: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: a mostly open chart gets its own support line')
