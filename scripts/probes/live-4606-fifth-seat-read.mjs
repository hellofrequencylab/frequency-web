// LIVE-4606: the read of the Fifth Seat count at a cut-off day. Fails until the count is replayed from the
// seat log up to the cut-off and no further, a frozen read is shown as it was saved without being counted
// again, the freeze asks the gate itself and takes only the cut-off day from the form, and none of it
// reaches for the service-role client.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fail = (m) => { console.error(m); process.exit(1) }
// Code only: a rule that is merely described in a comment is not a rule the code keeps.
const code = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const firstCall = (text, name) => text.indexOf(`${name}(`)

const RULES = 'lib/fifth-seat/cutoff.ts'
const BLOCK = 'app/(main)/admin/fifth-seat/cutoff-read.tsx'
const ACTION = 'app/(main)/admin/fifth-seat/cutoff-actions.ts'
const FORM = 'app/(main)/admin/fifth-seat/cutoff-freeze.tsx'

// 1. The replay reads the log up to the cut-off, and the rules are pure.
const rules = code(RULES)
if (!rules) fail(`${RULES} is missing: there is no read at a cut-off`)
for (const name of ['seatsHeldAt', 'readAtCutoff', 'parseSavedReads', 'serializeSavedReads', 'freezeRead']) {
  if (!new RegExp(`export function ${name}\\(`).test(rules)) fail(`${RULES} does not export ${name}`)
}
for (const banned of ['@/lib/supabase', 'server-only', "from 'next/", 'Date.now(']) {
  if (rules.includes(banned)) fail(`${RULES} is not pure: it mentions ${banned}`)
}
if (/new Date\(\s*\)/.test(rules)) fail(`${RULES} reads the clock itself: it may only use a now it is handed`)
for (const line of rules.split('\n').filter((l) => l.includes("from './reservations'"))) {
  if (!line.trimStart().startsWith('import type ')) fail(`${RULES} imports code from the record: only its types may come in`)
}
const replay = rules.slice(rules.indexOf('export function seatsHeldAt('), rules.indexOf('export interface ReadNumbers'))
if (!/if\s*\(\s*at\s*>=\s*endMs\s*\)\s*continue/.test(replay)) fail('the replay does not stop at the cut-off: a line at or after it must never be read')
if (!/dayStart\(addDays\(day,\s*1\)\)/.test(rules) || !rules.includes("from '@/lib/metrics/core'")) {
  fail('a cut-off day does not end at the start of the next Pacific day through the shared day helpers')
}
const theRead = rules.slice(rules.indexOf('export function readAtCutoff('))
for (const call of ['seatsHeldAt(', 'tallySeats(', 'countsTowardTest(']) {
  if (!theRead.includes(call)) fail(`the read at a cut-off does not go through ${call.slice(0, -1)}`)
}
const proofs = read('lib/fifth-seat/cutoff.test.ts')
for (const title of ['the same cut-off returns the same numbers after later reservations are added', "a frozen read is returned unchanged even when the seats' classes are different now"]) {
  if (!proofs.includes(title)) fail(`lib/fifth-seat/cutoff.test.ts has no test named: ${title}`)
}

// 2. The block shows a saved read without counting it again, and keeps the signature the page renders.
const block = code(BLOCK)
if (!block.includes('export async function CutoffRead({ cutoff }: { cutoff: string | null })')) fail(`${BLOCK} no longer exports CutoffRead({ cutoff })`)
const savedLookup = block.indexOf('saved.reads.get(day)')
const frozenBranch = savedLookup < 0 ? -1 : block.indexOf('if (frozen) {', savedLookup)
const frozenReturn = frozenBranch < 0 ? -1 : block.indexOf('return', frozenBranch)
if (frozenReturn < 0) fail(`${BLOCK} does not answer from the saved read when a day is frozen`)
for (const name of ['listClassedSeats', 'listSeatEvents', 'readAtCutoff']) {
  const at = firstCall(block, name)
  if (at < 0) fail(`${BLOCK} never calls ${name}, so a day that is not frozen has no read`)
  if (at < frozenReturn) fail(`${BLOCK} calls ${name} before it answers from the saved read: a frozen read must never be counted again`)
}
if (!block.includes('freezeRefusal(')) fail(`${BLOCK} does not ask the shared rule whether a read may be frozen`)

// 3. The freeze asks the gate itself and takes only the cut-off day from the form.
const action = code(ACTION)
if (!/^\s*'use server'\s*$/m.test(action.split('\n').find((l) => l.trim()) ?? '')) fail(`${ACTION} is not a 'use server' file`)
const gate = action.indexOf('await requireAdmin(')
if (gate < 0) fail(`${ACTION} does not call requireAdmin itself`)
for (const name of ['listClassedSeats', 'listSeatEvents', 'loadSavedReads', 'saveSavedReads']) {
  const at = firstCall(action, name)
  if (at < 0) fail(`${ACTION} never calls ${name}`)
  if (at < gate) fail(`${ACTION} calls ${name} before the gate`)
}
const formUses = action.match(/\bformData\b(?!\s*:)[^\n;]*/g) ?? []
if (formUses.length !== 1 || !formUses[0].startsWith("formData.get('cutoff')")) {
  fail(`${ACTION} must read exactly one thing from the form, formData.get('cutoff'): no number may come from the browser`)
}
if (!/parseInput\(cutoffDaySchema,\s*formData\.get\('cutoff'\)\)/.test(action)) fail(`${ACTION} does not parse the cut-off day before using it`)
for (const call of ['readAtCutoff(', 'freezeRead(', 'revalidatePath(']) {
  if (!action.includes(call)) fail(`${ACTION} does not call ${call.slice(0, -1)}`)
}
if (!/saveSavedReads\(serializeSavedReads\([^)]*\),\s*profileId,\s*[\w.]+\)/.test(action)) fail(`${ACTION} does not save under the staff member's own profile id, with the stamp of what it loaded`)
const form = code(FORM)
const named = form.match(/\bname=/g) ?? []
if (named.length !== 1 || !form.includes('name="cutoff"')) fail(`${FORM} must send the cut-off day and nothing else`)

// 3b. A save never writes over a save it did not see. Every frozen day lives in one text, so two people
// freezing two days at the same moment would otherwise leave one day silently dropped.
const record = code('lib/fifth-seat/reservations.ts')
const saveAt = record.indexOf('export async function saveSavedReads(')
if (saveAt < 0) fail('lib/fifth-seat/reservations.ts no longer exports saveSavedReads')
const save = record.slice(saveAt, record.indexOf('\n}\n', saveAt))
if (/\.upsert\(/.test(save)) fail('saveSavedReads writes with a plain upsert, which drops a read someone else froze a moment before')
for (const guard of [".insert(", ".eq('updated_at', stamp)", "'changed'"]) {
  if (!save.includes(guard)) fail(`saveSavedReads lost its guard (${guard}): it must insert when nothing is saved, and otherwise update only the save it loaded`)
}
for (const title of ['adds its day to the one they froze instead of writing over it', 'gives up after three tries, says nothing was changed, and does not call the page refreshed']) {
  if (!read('app/(main)/admin/fifth-seat/cutoff-actions.test.ts').includes(title)) fail(`app/(main)/admin/fifth-seat/cutoff-actions.test.ts has no test named: ${title}`)
}

// 4. Nothing here reaches for the service-role client: every read and write goes through the record.
for (const [file, text] of [[RULES, rules], [BLOCK, block], [ACTION, action], [FORM, form]]) {
  if (text.includes('@/lib/supabase/admin') || text.includes('createAdminClient')) fail(`${file} imports the service-role client`)
}
console.log('ok')
