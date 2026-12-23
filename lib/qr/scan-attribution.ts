// What a scan is allowed to claim. Pure, so the resolver (app/q/[slug]/route.ts) and its tests read one
// rule. Attribution needs consent, a matching Space and a valid source; anything unknown stays blank.

import { CONSENT_COOKIE, parseConsentChoice } from '@/lib/consent/cookie-consent'

// A scan can open the destination without attaching a source, referral or
// lead to a person. Require a single, unambiguous opt-in in every region.
export function scanConsent(headers: Headers): boolean {
  const choices: string[] = []
  for (const cookie of (headers.get('cookie') ?? '').split(';')) {
    const at = cookie.indexOf('=')
    if (at < 1) continue
    const name = cookie.slice(0, at).trim()
    const value = cookie.slice(at + 1).trim()
    if (name === 'fq_ga_optout' && value === '1') return false
    if (name === CONSENT_COOKIE) choices.push(value)
  }
  return choices.length === 1 && parseConsentChoice(choices[0]) === 'granted'
}

/**
 * Can a scanned code stand in for an invitation to a Circle with this access setting? Only where an
 * invitation is what opens the door. A Circle opened by a Space seat, a Space membership or a paid tier
 * is opened by that seat, membership or payment and by nothing a camera can read. A setting this code
 * does not recognise is not an invite.
 */
export function scanIsInvite(access: unknown): boolean {
  return access === null || access === undefined || access === 'open' || access === 'invite' || access === 'circle_members'
}
