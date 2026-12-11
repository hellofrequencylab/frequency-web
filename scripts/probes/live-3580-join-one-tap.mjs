// LIVE-3580: the /join beta box gets a visitor to an account in one tap. On 2026-12-11 frequ.co/signup had 12
// taps and 0 accounts; the one visitor who typed name, email and ZIP stopped on step 3, where the link was only
// sent after a separate "Confirm and send my link", so she was never emailed. Now the step-1 button sends the link
// and code, Google sits on top (hidden in webviews Google refuses), name and email show at once, and the bot
// check is mounted from the first step so that first send carries its token.
import { readFileSync } from 'node:fs'

const join = readFileSync('components/frequency/site/pages/join/frequency-join.tsx', 'utf8')
const fails = []

const cont = join.slice(join.indexOf('function onContinue'), join.indexOf('async function onPhoto'))
if (!/await send\(address\)/.test(cont) || !/setSentTo\(address\)/.test(cont)) fails.push('the step-1 button does not send the link')
if (cont.indexOf('send(address)') > cont.indexOf('go(PLACE)')) fails.push('the link is sent after leaving step 1')
const save = join.slice(join.indexOf('function saveEmail'), join.indexOf('function onContinue'))
if (save.includes('send(')) fails.push('the email field mails on blur (SCAN-906)')
if (!/'Join free'/.test(join)) fails.push('the step-1 button is not "Join free"')
if (/emailShown/.test(join)) fails.push('the email field still waits for the name')
if (!/<form action=\{signInWithGoogle\}/.test(join) || !/Continue with Google/.test(join)) fails.push('no Continue with Google on /join')
if (!/googleOk/.test(join) || !/Instagram/.test(join)) fails.push('Google shows inside webviews that refuse it')
// Mounted on the card (after the step section), not inside the last step only.
const bot = join.indexOf('<BotCheck key={botRound}')
if (bot < 0 || bot < join.lastIndexOf('</section>')) fails.push('the bot check mounts only on the last step')
if (!/pointer: coarse/.test(join)) fails.push('a phone gets the keyboard before reading the card')

if (fails.length) {
  console.error('LIVE-3580 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3580 ok: /join sends the link from step 1, offers Google, shows both fields at once')
