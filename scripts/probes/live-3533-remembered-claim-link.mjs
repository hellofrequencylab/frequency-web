// LIVE-3533: a signed-out organizer's claim link is remembered in the browser, so a sign-up by any door returns to
// the event with Claim still offered (the URL's ?claim= no longer has to survive the sign-up).
import { readFileSync } from 'node:fs'

const page = readFileSync('app/(main)/events/[slug]/event-member-page.tsx', 'utf8')
const button = readFileSync('app/events/claim/[token]/claim-button.tsx', 'utf8')
const lib = readFileSync('lib/events/remembered-claim.ts', 'utf8')
const fails = []

if (!/export function rememberedClaimToken\(slug: string/.test(lib)) fails.push('lib: no rememberedClaimToken')
if (!/raw\.slice\(0, at\) === slug/.test(lib)) fails.push('lib: token is not bound to the event slug')
if (!/const claim = sp\.claim \?\? rememberedClaimToken\(slug, \(await cookies\(\)\)\.get\(CLAIM_LINK_COOKIE\)\?\.value\)/.test(page))
  fails.push('page: claim does not fall back to the remembered link')
const signedOut = page.match(/oneTapFallbackHref=\{claimJoinHref \?\? '\/join'\} rememberSlug=\{event\.slug\}/g) ?? []
if (signedOut.length < 2) fails.push(`page: ${signedOut.length} of 2 signed-out claim buttons remember the link`)
if (!/rememberSlug\?: string/.test(button)) fails.push('button: no rememberSlug prop')
if (!/document\.cookie = `\$\{CLAIM_LINK_COOKIE\}=/.test(button)) fails.push('button: does not write the cookie')
if (!/samesite=lax/.test(button)) fails.push('button: cookie is not samesite=lax')
// Remembering never claims by itself: auto still needs claim_go, and a signed-out button never auto-fires.
if (!/if \(oneTapFallbackHref\) return\n\s*autoClaimStarted = true/.test(button)) fails.push('button: signed-out auto-claim guard missing')

if (fails.length) {
  console.error('LIVE-3533 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3533 ok: claim link remembered across sign-up')
