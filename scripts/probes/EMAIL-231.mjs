// EMAIL-231: the email check reads past the send seam's unsubscribe token. Every Space email compiles its
// unsubscribe link as %%SPACE_UNSUBSCRIBE_URL%%, which the check took for an unfilled mailing-list merge tag, so
// every new email showed "It still has a mailing-list merge tag" and a designed sequence step was held. Fails
// when the check stops reading past it, or when the seam's token changes without the check knowing.
import { readFileSync } from 'node:fs'
const check = readFileSync('lib/email-studio/send-check.ts', 'utf8')
const seam = readFileSync('lib/spaces/email.ts', 'utf8')
const bad = []
const token = seam.match(/export const SPACE_UNSUBSCRIBE_PLACEHOLDER = '([^']+)'/)?.[1]
if (!token) bad.push('the seam has no unsubscribe token')
else if (!check.includes(`const SEAM_TOKENS: readonly string[] = ['${token}']`)) bad.push('the check does not know the seam token')
if (!/function readable\(body: string\): string \{\n  let s = body \?\? ''\n  for \(const t of SEAM_TOKENS\) s = s\.split\(t\)\.join\(''\)/.test(check)) bad.push('the check still reads the token as a merge tag')
if (bad.length) {
  console.error('EMAIL-231: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-231: the email check reads past the unsubscribe token')
