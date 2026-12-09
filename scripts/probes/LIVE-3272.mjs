// LIVE-3272: the sign-in and sign-up emails carry a one-time code beside the link, and the page that asked
// takes it. Fails when the code is missing from either template, when nothing verifies it, or when the
// "check your email" screens (/sign-in/confirm and the /join last step) have no box to type it into.
import { readFileSync, existsSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []

for (const f of ['supabase/templates/magic_link.html', 'supabase/templates/confirmation.html']) {
  if (!/\{\{\s*\.Token\s*\}\}/.test(read(f))) bad.push(`${f} has no one-time code ({{ .Token }})`)
}
if (/\{\{\s*\.Token\s*\}\}/.test(read('supabase/templates/recovery.html'))) {
  bad.push('the password reset email carries a sign-in code (reset stays link-only)')
}

const actions = read('app/sign-in/actions.ts')
if (!/export async function signInWithEmailCode\b/.test(actions)) bad.push('no server action verifies the emailed code')
if (!/verifyOtp\(\{\s*email,\s*token,\s*type:\s*'email'\s*\}\)/.test(actions)) bad.push('the code action does not verify with Supabase verifyOtp type email')
const codeFn = actions.slice(actions.indexOf('export async function signInWithEmailCode'))
if (!/rateLimitOk\('signin:code-email'/.test(codeFn)) bad.push('the code action has no per-mailbox throttle')
if (!/finishSignIn\(/.test(codeFn)) bad.push('the code action skips finishSignIn (seats, orders, the /join finish)')

const form = read('app/sign-in/email-code-form.tsx')
if (!/autoComplete="one-time-code"/.test(form) || !/signInWithEmailCode/.test(form)) bad.push('no code box posts to the code action')
const confirmPage = read('app/sign-in/confirm/page.tsx')
if (!/<EmailCodeForm\b/.test(confirmPage)) bad.push('/sign-in/confirm has no code box')
if (/<ReturnHome \/>/.test(confirmPage) || !/<ReturnHome auto=\{!withCode\} \/>/.test(confirmPage)) bad.push('/sign-in/confirm still counts down home while the code box is open')
if (!/<EmailCodeForm\b/.test(read('components/frequency/site/pages/join/frequency-join.tsx'))) bad.push('the /join check-your-email step has no code box')

if (bad.length) {
  console.error('LIVE-3272: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-3272 ok: both sign-in emails carry a code and both check-your-email screens take it')
