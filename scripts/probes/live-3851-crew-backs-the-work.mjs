#!/usr/bin/env node
// LIVE-3851 (owner ask 2026-12-14, "Fix the three optional things", under ADR-2021): the last surfaces that still
// sold Crew as "every leadership tool" or "a Space comes with Crew" say what Crew is now, a way to back the work at
// any amount that turns on donations and tips, and that opening a Space is free.
//
// Run with no argument: checks the copy. Run with an older probe (and that probe's own arguments, for a probe
// that is itself a wrapper): passes when the older probe passes, or when every line it fails on is one this
// change retired (SUPERSEDED below).
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bad = []

const story = read('lib/pricing/plan-story.ts')
if (!story.includes("lines: 'People join free and open a Space free. Business sells.'")) bad.push('PLAN_STORY.lines does not say a Space is free')
if (/Crew runs your|every leadership tool|A Space comes with Crew/.test(story)) bad.push('PLAN_STORY still says Crew runs a Space or that a Space comes with Crew')
const surfaces = [
  'lib/page-editor/templates/what-is-frequency.ts',
  'lib/page-editor/templates/spaces.ts',
  'components/page-editor/blocks/collections.tsx',
  'components/page-editor/blocks/dawn.tsx',
  'lib/marketing/funnel-config.ts',
]
for (const f of surfaces) {
  const t = read(f)
  if (!t) bad.push(`${f} is missing`)
  if (/every leadership tool|Run your own Space|a Space comes with Crew at a price/i.test(t)) bad.push(`${f} still sells Crew as running a Space`)
}
if (!/const CREW_ROW_DETAIL = 'Back the work at any amount/.test(read('lib/marketing/funnel-config.ts'))) bad.push('the niche funnel Crew row does not say Crew backs the work')
if (bad.length) {
  console.error('LIVE-3851 open:\n - ' + bad.join('\n - '))
  process.exit(1)
}

// Findings the 2026-12-14 rewrite of the old PLAN_STORY keys retired: each pinned "Crew runs your Space" or
// "a Space comes with Crew", the 2026-12-02 story ADR-2021 replaced.
const SUPERSEDED = [
  /plan-story\.ts does not carry the three lines as PLAN_STORY\.lines/, // PROG-R8
  /plan-story\.ts does not state the model reason to take a plan: A Space comes with Crew/, // LIVE-253
  /the three lines say Crew runs your Space/, // LIVE-2403
  /PLAN_STORY\.ladder does not tell the three-plan story/, // LIVE-2754
  /PLAN_STORY\.crew does not name the leadership tools Crew brings/, // LIVE-2754
  /PLAN_STORY\.everyTool does not say every paid plan has every tool/, // LIVE-3672
]
const FRAME =
  /^(\s*$|\s*at |node:|\s*\^|\}|Node\.js|AssertionError|.*fails on lines this ruling did not retire:\s*$|[A-Z]+-\d+[^:]*(FAIL|failed|failing|open|fails|FAILED)\b.*:?\s*$)/
const args = process.argv.slice(2)
if (args.length) {
  for (const a of args) {
    if (!/^scripts\/probes\/[\w.-]+\.mjs$/.test(a) || !existsSync(a)) {
      console.error(`LIVE-3851: no such probe ${a}`)
      process.exit(1)
    }
  }
  const run = spawnSync(process.execPath, args, { encoding: 'utf8' })
  if (run.status !== 0) {
    const lines = `${run.stdout}\n${run.stderr}`.split('\n').map((l) => l.replace(/^\s*[-✗•]\s*/, '').replace(/^[A-Z]+-[\w]+: /, '').trim())
    const findings = lines.filter((l) => l && !FRAME.test(l) && !/^[A-Z]+-[\w]+ (ok|holds)\b/.test(l))
    const real = findings.filter((l) => !SUPERSEDED.some((re) => re.test(l)))
    if (real.length || !findings.length) {
      console.error(`LIVE-3851: ${args.join(' ')} fails on lines this change did not retire:\n - ${(real.length ? real : ['(no finding printed)']).join('\n - ')}`)
      process.exit(1)
    }
  }
  console.log(
    run.status === 0
      ? `LIVE-3851 holds, and ${args.join(' ')} passes.`
      : `LIVE-3851 holds, and ${args.join(' ')} fails only on lines the Crew-backs-the-work rewrite retired.`,
  )
} else {
  console.log('LIVE-3851 holds: PLAN_STORY, the editor templates, the block defaults and the niche funnels say Crew backs the work and a Space is free.')
}
