// LIVE-3183: the space-drips stall alarm stops paging outside the personal send window. Personal steps
// only send Tue to Thu 8 to 10am Pacific; outside it a due step is held to the next window on purpose,
// so "nothing sent" is normal there. Inside the window, due work that did not send still alarms.
// Fails while the alarm counts only sends at every hour, or reads a clock rule of its own.
import { readFileSync } from 'node:fs'

const bad = []
const route = readFileSync('app/api/cron/space-drips/route.ts', 'utf8')
const personal = readFileSync('lib/spaces/drip-personal.ts', 'utf8')
const runner = readFileSync('lib/spaces/drip-runner.ts', 'utf8')

// The window helper the runner gates on is the one the alarm reads.
if (!/export function inPersonalSendWindow\(now: Date\): boolean/.test(personal)) bad.push('the window helper moved')
if (!/if \(!inPersonalSendWindow\(now\)\) return \{ kind: 'wait'/.test(runner)) bad.push('the runner no longer holds outside the window (premise changed)')
if (!/import \{ inPersonalSendWindow \} from '@\/lib\/spaces\/drip-personal'/.test(route)) bad.push('the cron does not reuse the runner window helper')
if (/getUTCDay|getDay\(|America\/Los_Angeles|Pacific'/.test(route.replace(/\/\/.*$/gm, ''))) bad.push('the cron carries a clock rule of its own')

const call = route.match(/reportFollowUp\('space-drips',[^\n]*\)/)?.[0] ?? ''
if (!call) bad.push('the space-drips stall report is gone (SEC-020)')
if (/delivered: result\.sent \+ result\.completed \+ result\.stopped \}/.test(call)) bad.push('the alarm still counts only sends at every hour')
if (!/const inWindow = inPersonalSendWindow\(new Date\(\)\)/.test(route)) bad.push('the alarm never asks whether the pass ran inside the send window')
if (!/delivered: inWindow \? handled : handled \+ result\.held/.test(call)) bad.push('outside the window a deliberate hold still reads as a stall, or inside it a hold hides one')
if (!/const handled = result\.sent \+ result\.completed \+ result\.stopped/.test(route)) bad.push('inside the window the alarm no longer measures sends')

if (bad.length) {
  console.error('LIVE-3183: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-3183: inside the Tue to Thu 8 to 10am Pacific window due work that did not send alarms; outside it a hold to the window is not a stall')
