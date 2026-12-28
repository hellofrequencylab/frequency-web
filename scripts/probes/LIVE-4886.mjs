// LIVE-4886: staff can queue, prepare and send a printed member card to InstantCard, and money moves only
// on one staff click with the owner's switch on. Fails on the tree before: no order client, no queue on
// /admin/cyberunicorn. Checks the consequences: every queue action is staff gated, Send to print refuses
// while INSTANTCARD_ORDERING is off and when the balance is not confirmed, and the switch is documented.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')

const order = read('lib/cards/instantcard-order.ts')
if (!order) bad.push('no InstantCard order client')
else {
  const submit = order.slice(order.indexOf('export async function submitPrintJob'))
  if (!/^export async function submitPrintJob[^\n]*\n\s*if \(!instantCardOrderingEnabled\(\)\) return \{ ok: false/m.test(submit)) bad.push('submit does not refuse first while ordering is off')
  if (!/envFlag\('INSTANTCARD_ORDERING'\)/.test(order)) bad.push('the switch is not read with envFlag')
  if (!/if \(!balanceCovers\(/.test(submit)) bad.push('submit does not check the balance first')
  if (!/return false\s*\n\}/.test(order.slice(order.indexOf('export function balanceCovers')))) bad.push('the balance check does not fail closed')
}

const actions = read('lib/member-cards/print-actions.ts')
if (!actions) bad.push('no staff queue actions')
else {
  const exported = [...actions.matchAll(/^export async function (\w+)/gm)].map((m) => m[1])
  for (const name of ['listPrintQueue', 'requestPrintedCard', 'preparePrintedCard', 'previewPrintedCard', 'submitPrintedCard', 'cancelPrintedCard']) {
    if (!exported.includes(name)) bad.push(`missing action ${name}`)
  }
  for (const name of exported) {
    const body = actions.slice(actions.indexOf(`export async function ${name}`)).split(/\n\}\n/)[0]
    if (!/consoleStaffGate\(\)/.test(body)) bad.push(`${name} is not staff gated`)
  }
  if (!/const record = includedOwnCardRecord\(offer\)\s*\n\s*if \(!record\) return fail/.test(actions)) bad.push('a card that costs the member money can be queued without checkout')
}

if (!/<PrintQueueSection \/>/.test(read('app/(main)/admin/cyberunicorn/page.tsx'))) bad.push('the queue is not on /admin/cyberunicorn')
if (!/disabled=\{pending \|\| !orderingOn\}/.test(read('components/member-cards/print-queue.tsx'))) bad.push('Send to print is not disabled while ordering is off')
if (!/^INSTANTCARD_ORDERING=$/m.test(read('.env.example'))) bad.push('.env.example does not list INSTANTCARD_ORDERING blank')
if (!/^## InstantCard ordering/m.test(read('docs/RUNBOOKS.md'))) bad.push('no RUNBOOKS gate for InstantCard ordering')

if (bad.length) {
  console.error(bad.map((x) => `✗ ${x}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-4886: printed card queue is staff only, and Send to print spends nothing while the switch is off or the balance is unconfirmed')
