// EMAIL-096: a new Space owner gets one onboarding email (day 1) with the offer of a free 10-minute walkthrough, not four.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const emails = read('lib/marketing/operator-emails.ts')
if (!/export const OPERATOR_SEND_DAYS: readonly OperatorDay\[\] = \[1\]/.test(emails)) bad.push('the operator run still sends more than day 1')
// The call link lives in one place (lib/events/creator-call.ts); the day 1 email reads it from there.
const call = read('lib/events/creator-call.ts')
// LIVE-3027 (owner 2026-12-02): the one path is now Daniel's /walkthrough page; the old Space Book link still counts.
if (!/export const CREATOR_CALL_PATH = (`\/spaces\/\$\{CREATOR_CALL_SPACE_SLUG\}\/book\?service=\$\{CREATOR_CALL_SERVICE_ID\}`|'\/walkthrough')/.test(call)) bad.push('the creator call has no single path to offer')
if (!emails.includes("import { CREATOR_CALL_PATH } from '@/lib/events/creator-call'") || !/\$\{CREATOR_CALL_PATH\}/.test(emails)) bad.push('the day 1 email does not offer the creator call')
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
