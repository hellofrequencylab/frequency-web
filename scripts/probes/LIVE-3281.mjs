#!/usr/bin/env node
// LIVE-3281 (owner 2026-12-09: Starter Circles should be "a much more cohesive thing for anybody new to
// come in and feel comfortable starting their circle ... make sure every part of the process is clear").
// Pins the consequence: the Starter page draws the same kit for every Starter (four steps, first meetup,
// what you need, an invite to copy, ground rules), the start button says what it does, the kit follows
// the Host into the builder, and the gallery card opens the Starter's page.
import { readFileSync } from 'node:fs'

const r = (p) => readFileSync(p, 'utf8')
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
const bad = []
const page = code(r('app/(main)/circles/starter/[slug]/page.tsx'))
for (const s of ['How starting works', 'Your first meetup', 'What you need', 'The invite', 'Three ground rules', '<CopyInvite', 'START_STEPS']) {
  if (!page.includes(s)) bad.push(`the Starter page has no "${s}"`)
}
if (/pillarsInside|Weekend Gathering|The Thread|blueprint|Remix\b/.test(page)) bad.push('the Starter page still shows insider sections or words')
const kit = r('lib/circles/starter-kit.ts')
if (!/START_STEPS[\s\S]*Pick an idea[\s\S]*Make it yours[\s\S]*Invite three people[\s\S]*Hold your first meetup/.test(kit)) bad.push('the four steps changed')
for (const f of ['components/circles/starter-claim.tsx', 'components/circles/builder/remix-button.tsx']) {
  if (!r(f).includes("'Start this Circle'")) bad.push(`${f} does not say Start this Circle`)
}
if (!/<StarterKitPanel editorNotes=\{draft\.editorNotes\}/.test(r('components/circles/builder/circle-builder.tsx'))) bad.push('the kit does not follow the Host into the builder')
if (!r('app/(main)/circles/templates/page.tsx').includes('href={`/circles/starter/${t.slug}`}')) bad.push('a gallery card does not open its Starter page')
if (!/## Start from a Starter Circle/.test(r('content/help/leading/how-to-start-a-circle.md'))) bad.push('the help article does not cover Starter Circles')
if (bad.length) {
  console.error('LIVE-3281: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-3281: ok')
