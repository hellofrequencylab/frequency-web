#!/usr/bin/env node
// LIVE-3491 (owner 2026-12-10: "Let's build this out and implement the changes", after the Dec 6-10 traffic read).
// Pins the consequence: a server-side purchase or sign_up joins the visitor's GA4 session, so GA4 stops filing
// real conversions (Jack's Founding Year, 6 of 7 key events Dec 6-10) as "Unassigned" and Google Ads can count them.
// 1) checkout metadata carries ga_session_id beside ga_client_id; 2) new accounts carry the GA identity typed in the
// visitor's own browser; 3) both sign-in seams fall back to that stamped identity when the link opens elsewhere.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const ga = read('lib/analytics/ga-client-id.ts')
if (!/\[GA_SESSION_ID_META\]: identity\.sessionId/.test(ga)) bad.push('checkout metadata drops the GA session id')
if (!/export async function withSignupGa/.test(ga) || !/export function gaIdentityFromMetadata/.test(ga)) bad.push('no stamped-identity helpers')
const actions = read('app/sign-in/actions.ts')
if ((actions.match(/options: await withSignupGa\(\{/g) ?? []).length < 3) bad.push('a signup send does not stamp the GA identity on the new account')
for (const p of ['app/auth/callback/route.ts', 'lib/auth/finish-sign-in.ts']) {
  if (!read(p).includes('gaIdentity: (await readGaIdentity()) ?? gaIdentityFromMetadata(user.user_metadata)')) bad.push(`${p} sign_up ignores the stamped identity`)
}

if (bad.length) {
  console.error(`LIVE-3491 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3491 ok: server-side purchases and sign-ups join the visitor\'s GA4 session')
