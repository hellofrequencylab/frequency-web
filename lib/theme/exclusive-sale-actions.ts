'use server'

// OWN THIS THEME! (LIVE-4202): thin server actions over lib/theme/exclusive-sale.ts for the one-button upsell
// (components/themes/own-this-theme-button.tsx). Each re-resolves the Space and re-gates the caller as one of the people
// who run it, like the domain purchase actions. Everything is behind themeExclusivesOpen(), off until THEME_EXCLUSIVES_ENABLED.

import { headers } from 'next/headers'
import { getCallerProfile } from '@/lib/auth'
import { getSpaceById } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { sandboxRefusal } from '@/lib/spaces/sandbox-guard'
import { authorizeWebsiteEditor } from '@/lib/sites/editor/authorization'
import { normalizeHost } from '@/lib/sites/host'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { rateLimitOk } from '@/lib/rate-limit'
import { onPageCheckoutAvailable } from '@/lib/billing/stripe-browser'
import { createThemeExclusiveCheckout, recordThemeExclusiveFromSessionId, themeOffer } from '@/lib/theme/exclusive-sale'

/** The caller as an editor of `spaceId`, or null on any miss. Two sign-ins count, both read from the request itself:
 *  the Frequency session (Identity and branding), and the site-admin pass on a Space's own site host, which is how the
 *  website editor signs people in (LIVE-4363: before, the editor's offer check read no session there and the button never
 *  showed). The pass is signed and bound to that host and Space, so it opens only the Space it was issued for. */
async function authorizeBuyer(spaceId: string): Promise<string | null> {
  if (!spaceId) return null
  const caller = await getCallerProfile()
  if (caller?.id) {
    const space = await getSpaceById(spaceId)
    if (!space) return null
    const caps = await getSpaceCapabilities(space, caller.id)
    if (caps.canEditProfile) return space.id
  }
  const requestHost = normalizeHost((await headers()).get('host'))
  const editor = requestHost ? await authorizeWebsiteEditor(requestHost) : null
  return editor?.space.id === spaceId ? spaceId : null
}

/** Is the button shown? Only for a theme this Space may own right now; every miss reads as "no button". */
export async function ownThisThemeOffer(spaceId: string, themeId: string): Promise<boolean> {
  const id = await authorizeBuyer(spaceId)
  if (!id || (await sandboxRefusal(id))) return false
  return (await themeOffer(id, themeId)).sellable
}

/** Hold the theme and start its checkout. Returns EITHER an on-page client secret or a hosted Checkout URL
 *  (docs/CHECKOUT.md), never both. A caller whose on-page form failed passes `forceHosted`. */
export async function startOwnThisTheme(
  spaceId: string,
  themeId: string,
  opts?: { forceHosted?: boolean },
): Promise<ActionResult<{ url?: string; clientSecret?: string; sessionId?: string }>> {
  const id = await authorizeBuyer(spaceId)
  if (!id) return fail('Only the people who run this Space can own a theme for it.')
  const sandbox = await sandboxRefusal(id) // a practice sandbox never pays
  if (sandbox) return fail(sandbox)
  if (!(await rateLimitOk('theme_exclusive_start', id, 10, '1 m', { whenUnconfigured: 'allow' }))) return fail('Too many attempts. Try again in a minute.')
  const result = await createThemeExclusiveCheckout({ spaceId: id, themeId, ui: opts?.forceHosted ? 'hosted' : onPageCheckoutAvailable() ? 'elements' : 'hosted' })
  if (result.clientSecret) return ok({ clientSecret: result.clientSecret, sessionId: result.sessionId })
  if (result.url) return ok({ url: result.url })
  return fail(result.error ?? 'Could not start checkout for this theme. Try again.')
}

/** Settle an on-page payment the moment it succeeds, without waiting for the webhook (docs/CHECKOUT.md section 3). */
// authz-ok: STRIPE IS THE AUTHORITY. recordThemeExclusiveFromSessionId re-fetches the session from Stripe and acts only on a
// paid `theme_exclusive` session, claiming its hold once, so the most a caller can do with someone else's session id is
// settle a sale that was really paid for, which the webhook does unprompted seconds later. Nothing is read back but a boolean.
export async function settleOwnThisTheme(sessionId: string): Promise<ActionResult<{ settled: boolean }>> {
  if (!sessionId || !sessionId.startsWith('cs_')) return fail('Not a checkout session.')
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (!(await rateLimitOk('settle_theme_exclusive', ip, 30, '1 m', { whenUnconfigured: 'allow' }))) return fail('Too many attempts. Try again in a minute.')
  try {
    return ok({ settled: (await recordThemeExclusiveFromSessionId(sessionId)) === 'sold' })
  } catch (e) {
    // Never fatal to the buyer: they paid, and the webhook still settles. Loud, so a miss is seen.
    console.error('[theme-exclusive] on-page settle failed; the webhook is now the only path', e instanceof Error ? e.message : '')
    return ok({ settled: false })
  }
}
