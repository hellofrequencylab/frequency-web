#!/usr/bin/env node
// Free programs pay creators back (owner rulings 2026-11-29, feature map items 2 and 3,
// https://claude.ai/artifact/By4KjZKRUQNrMKsYMg4iPa). One probe per row:
// `node scripts/probes/free-programs-2026-11-29.mjs <ID>`. Each checks the consequence its row names in
// the code a member or the nightly rollup actually runs through. Exit 1 (FAIL) while the gap stands.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) =>
  (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const PROBES = {
  // Joining a Space's free Journey or adopting its Practice asks "Let this Space keep in touch?", and
  // a yes makes the person that Space's contact with a permission record.
  'LIVE-2570': () => {
    const f = []
    const journeyAction = code('app/(main)/journeys/actions.ts')
    const practiceAction = code('app/(main)/practices/actions.ts')
    const capture = code('lib/crm/lead-capture.ts')
    if (!/keepInTouchAfterJourney/.test(journeyAction)) f.push('joining a free Journey never asks to keep in touch')
    if (!/keepInTouchAfterPractice/.test(practiceAction)) f.push('adopting a Space Practice never asks to keep in touch')
    if (!/keepInTouch/.test(code('components/journey/discovery-widgets.tsx'))) f.push('the Start Journey button shows no question')
    if (!/keepInTouch/.test(code('components/practice/adopt-practice-button.tsx'))) f.push('the Adopt panel shows no question')
    if (!/recordContactConsent/.test(capture) || !/'free_program'/.test(capture)) f.push('a yes leaves no contact and no permission record in the Space')
    return f
  },
  // People completing a Space's free Practices and Journeys is an earned standing signal, written
  // nightly, and paid programs never count.
  'LIVE-2571': () => {
    const f = []
    const standing = code('lib/spaces/standing.ts')
    const rollup = code('lib/spaces/standing-rollup.ts')
    if (!/'programs'/.test(standing)) f.push('standing has no free-program completion signal')
    if (!/programs/.test(rollup) || !/journey_enrollments/.test(rollup)) f.push('the nightly rollup never counts free program completions')
    if (!/order_id/.test(rollup)) f.push('a paid Journey completion could count toward standing')
    return f
  },
}

const id = process.argv[2]
const probe = PROBES[id]
if (!probe) {
  console.error(`unknown row ${id}; known: ${Object.keys(PROBES).join(', ')}`)
  process.exit(2)
}
const failures = probe()
if (failures.length) {
  console.log(`FAIL ${id}:\n  - ${failures.join('\n  - ')}`)
  process.exit(1)
}
console.log(`PASS ${id}`)
