#!/usr/bin/env node
// EMAIL-216: the old canvas email editor and its pickers are gone (after EMAIL-215 removed the shell that mounted
// them). Checks: (1) the files are deleted, the email-design client no longer exports them, nothing imports them;
// (2) what their rows pinned still holds in the Email app writer or the send path:
//   EMAIL-025 Event and Circle cards render and refresh at send; EMAIL-029 no email reads the violet and the stock
//   hero ships; EMAIL-032/033/034 the writer has Preview, Undo and a first-name insert; EMAIL-162 blocks move up and
//   down by tap; LIVE-1058 the writer keeps the block layout; LIVE-2336 a click selects a block in place;
//   LIVE-1317 the lifecycle mail consequences (reused from lifecycle-copy.mjs) and the preference and policy copy.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { emailConsequences } from './lifecycle-copy.mjs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const GONE = ['canvas/canvas-block.tsx', 'canvas/editable-slot.tsx', 'data-picker-actions.ts', 'data-picker.tsx', 'email-canvas-editor.tsx', 'email-canvas-model.ts', 'merge-tag-picker.tsx', 'product-picker-actions.ts', 'product-picker.tsx']
for (const f of GONE) if (existsSync(`components/admin/email-studio/${f}`)) bad.push(`components/admin/email-studio/${f} still exists`)
if (/NodeEmailCanvasEditor|NodeSeeder/.test(code(read('modules/email-design/client.ts')))) bad.push('the email-design client still exports the canvas editor')
const walk = (d, out = []) => {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p)
  }
  return out
}
const OLD = /from ['"][^'"]*email-studio\/(canvas\/[a-z-]+|data-picker(-actions)?|email-canvas-(editor|model)|merge-tag-picker|product-picker(-actions)?)['"]/
for (const f of ['app', 'components', 'lib', 'modules'].flatMap((d) => walk(d))) if (OLD.test(code(read(f)))) bad.push(`${f} still imports the old canvas editor`)

// EMAIL-025
const render = read('lib/email-studio/render.ts')
if (!/case 'eventCard':\s*return eventCard\(/.test(render) || !/case 'circleCard':\s*return circleCard\(/.test(render)) bad.push('the renderer lost the Event or Circle card')
if (/createAdminClient|from\('events'\)|from\('circles'\)/.test(render)) bad.push('the renderer reads live data')
const resolver = read('lib/email-studio/data-blocks.ts')
if (!/export async function resolveDataBlockRefs/.test(resolver) || !/is\('removed_at', null\)/.test(resolver)) bad.push('the send-time card refresh is gone')
if (!/resolveDataBlockRefs\(await resolveProductRefs\(/.test(read('lib/email-studio/send.ts'))) bad.push('the send compile does not refresh the cards')
const blocks = read('components/frequency/email/editor-blocks.tsx')
if (!/t === 'eventCard'/.test(blocks) || !/t === 'circleCard'/.test(blocks)) bad.push('the app writer does not draw the Event and Circle cards')

// EMAIL-029
const emailModules = ['lib/email.ts', 'lib/email-studio/shell.ts', 'lib/email-studio/render.ts', 'lib/email-react/shell.tsx', 'lib/email-react/receipt.tsx']
for (const m of emailModules) if (/palette\.(primary|onPrimary)\b/.test(code(read(m)))) bad.push(`${m} reads the violet palette.primary`)
for (let n = 1; n <= 5; n++) {
  const p = `public/brand/frequency/email/hero-${n}.jpg`
  if (!existsSync(p) || statSync(p).size > 120_000) bad.push(`${p} is missing or too big`)
}
for (const f of ['lib/email.ts', 'lib/email-studio/shell.ts', 'lib/email-react/shell.tsx']) if (!code(read(f)).includes('pickStockHero')) bad.push(`${f} does not mount the stock hero`)

// EMAIL-032 / 033 / 034, EMAIL-162, LIVE-1058, LIVE-2336
const editor = read('components/frequency/email/editor.tsx')
if (!/aria-pressed=\{preview\}/.test(editor)) bad.push('the writer has no Preview')
if (!/aria-label="Undo"/.test(editor)) bad.push('the writer has no Undo')
if (!/data-tok="contact\.first_name"/.test(editor)) bad.push('the writer cannot insert a first name')
if (!/aria-label="Move up"/.test(blocks) || !/ed\.move\(picked\.nid, -1\)/.test(editor)) bad.push('blocks cannot move up and down by tap')
if (!/\bblocks\b/.test(read('components/frequency/email/use-email-editor.ts'))) bad.push('the writer does not keep the block layout')
if (!/ed\.setSelected\(b\.nid\)/.test(editor)) bad.push('a click does not select a block in place')

// LIVE-1317
const preferences = read('app/manage-emails/manage-form.tsx')
if (!/Changes save automatically/.test(preferences) || !/setStates\(prev\)/.test(preferences)) bad.push('the preference copy or rollback changed')
const policy = read('app/space-email-policy/page.tsx')
if (!/when its plan and settings allow it/.test(policy) || !/Contacts you import start as not opted in/.test(policy)) bad.push('the sender policy copy changed')
try {
  const r = await emailConsequences(process.cwd())
  assert.ok(r.cases > 0)
} catch (e) {
  bad.push(`lifecycle mail consequences failed: ${e.message}`)
}

if (bad.length) {
  console.error(`EMAIL-216 FAILED:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('EMAIL-216 ok: the old canvas editor is gone; the app writer and the send path keep what it promised')
