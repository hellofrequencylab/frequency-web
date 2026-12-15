// LIVE-3846: the team onboarding Auto tasks that ticked themselves off by hand now have a real proof.
// Consequence measured, from the tree:
//   1. only L2.9 (a reading task that makes nothing) is left without a proof;
//   2. each feature that left no row of its own writes one audit row of who did it (dry run, challenge add
//      and delete, sign-in link, library revoke, email check refusal), and the proof reads that action key.
import { readFileSync } from 'node:fs'

const fail = []
const read = (p) => readFileSync(p, 'utf8')
const proofs = read('lib/team/onboarding/proofs.ts')
for (const key of ['C4', 'L1.2', 'L1.10', 'L2.8', 'L3.10', 'L3.12', 'L4.7', 'L4.10', 'L6.7', 'L7.5', 'L8.11', 'L9.5']) {
  const quoted = /^[A-Z]\d+$/.test(key) ? new RegExp(`\\n  ${key}: `) : new RegExp(`\\n  '${key.replace('.', '\\.')}': `)
  if (!quoted.test(proofs)) fail.push(`${key} has no proof`)
}
const writes = [
  ['app/(main)/admin/import/actions.ts', 'import.dry_run'],
  ['app/(main)/admin/content/actions.ts', 'content.challenge.create'],
  ['app/(main)/admin/content/actions.ts', 'content.challenge.delete'],
  ['app/(main)/admin/actions.ts', 'member.magic_link.sent'],
  ['app/(main)/admin/build-access/actions.ts', 'build_access.revoke'],
  ['app/(main)/admin/email-studio/send-actions.ts', 'email.check.refused'],
]
for (const [file, action] of writes) {
  if (!read(file).includes(`action: '${action}'`)) fail.push(`${file} does not record ${action}`)
  if (!proofs.includes(`'${action}'`)) fail.push(`no proof reads ${action}`)
}
if (!/const NO_PROOF_YET = \['L2\.9'\]/.test(read('lib/team/onboarding/proofs.test.ts'))) fail.push('the no-proof list is not down to L2.9')
if (fail.length) {
  console.error(`LIVE-3846: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: 12 more onboarding tasks tick themselves off from a real save')
