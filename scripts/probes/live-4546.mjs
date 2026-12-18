#!/usr/bin/env node
// LIVE-4546: the /join email step (captureLead, beta_induction) sits behind the bot check's token.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const fails = []

const action = read('app/join/(induction)/lead-actions.ts')
if (!/import \{ botCheckMissing \} from '@\/lib\/auth\/bot-check'/.test(action)) fails.push('lead-actions: does not read botCheckMissing')
if (!/botToken\?: string/.test(action)) fails.push('lead-actions: captureLead takes no botToken')
if (!/'beta_induction' && botCheckMissing\(/.test(action)) fails.push('lead-actions: beta_induction lead is not refused without a token')

for (const [file, label] of [
  ['components/frequency/site/pages/join/frequency-join.tsx', 'frequency-join'],
  ['components/frequency/site/pages/pricing/member-join.tsx', 'member-join'],
  ['app/join/(induction)/induction.tsx', 'induction'],
]) {
  const src = read(file)
  if (!/captureLead\(\{[^}]*\bbotToken\b/.test(src)) fails.push(`${label}: captureLead is not given the bot token`)
}

const test = read('app/join/(induction)/lead-actions.test.ts')
if (!/captureLead behind the bot check \(LIVE-4546\)/.test(test)) fails.push('test: no bot check cases')

if (fails.length) {
  console.error('LIVE-4546 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('LIVE-4546 ok')
