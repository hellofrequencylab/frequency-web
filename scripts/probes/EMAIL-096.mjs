// EMAIL-096: a new Space owner gets one onboarding email (day 1) with the offer of a 15-minute call, not four.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const emails = read('lib/marketing/operator-emails.ts')
if (!/export const OPERATOR_SEND_DAYS: readonly OperatorDay\[\] = \[1\]/.test(emails)) bad.push('the operator run still sends more than day 1')
if (!emails.includes("CREATOR_CALL_PATH = '/spaces/danieltyack/book?service=480bf0fe-4b07-4ab2-9644-5841c05ddfe4'")) bad.push('the day 1 email does not offer the creator call')
if (!emails.includes('PLAN_STORY.crewSpace')) bad.push('the Crew line is gone')

const lifecycle = read('lib/marketing/operator-lifecycle.ts')
if (!lifecycle.includes('[...OPERATOR_SEND_DAYS]')) bad.push('the daily run does not read OPERATOR_SEND_DAYS')

const provision = read('lib/spaces/provision.ts')
if (/sendOperatorEmailForSpace\(/.test(provision)) bad.push('a day 0 email still goes out at Space creation')

if (bad.length) {
  console.error('EMAIL-096 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('EMAIL-096 PASS')
