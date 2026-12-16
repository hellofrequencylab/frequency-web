'use server'

// THE PAY-FIRST FOUNDER PATH (owner 2026-12-16, LIVE-4210). The Founding Year buttons used to start a Space, walk its
// setup (name, theme, Spotlight) and leave the payment for the very end. Daniel asked for the payment first. So
// /founding/<plan> takes the Founding Year payment before anything else (email, then card), and /spaces/<slug>/welcome
// books the setup call and offers the optional name, offer and look afterwards.
//
// A Space plan is billed to a Space (the subscription, the Founding Year record and the course seat all key on its
// id), so the money path stays exactly the one every other Space plan uses: startSpaceLoadoutCheckout and its settle.
// What is new is only WHEN the Space is made. startFounderCheckout makes a private placeholder Space named after
// the person, marks it `preferences.founderPayFirst`, and opens its checkout on the same page. A second press reuses
// that Space, so a closed checkout never leaves a trail of placeholders behind.
//
// saveFounderSetup is the optional step after paying (owner card 2026-12-16, "Pay first, hide the free card"): a
// business name, what they offer and a look, every one skippable, because the setup call books first. Every write goes through the action the console already uses for it (updateSpaceProfile,
// changeSpaceHandle, applyMegaTheme behind the same edit check), so nothing here can do what the owner could not
// already do in their settings.

import { headers } from 'next/headers'
import { SITE_URL } from '@/lib/site'
import { getMyProfileId } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { rateLimitOk } from '@/lib/rate-limit'
import { botCheckMissing } from '@/lib/auth/bot-check'
import { finishSignIn } from '@/lib/auth/finish-sign-in'
import { stripe } from '@/lib/billing/stripe'
import { recordSpacePlanFromSessionId } from '@/lib/billing/space-plan-checkout'
import { createAdminClient } from '@/lib/supabase/admin'
import { createSpace } from '@/lib/spaces/provision'
import { getSpaceById, getSpaceBySlug, patchSpacePreferences } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { listOperatedSpaces } from '@/lib/spaces/operated'
import { updateSpaceProfile } from '@/lib/spaces/profile-settings'
import { changeSpaceHandle } from '@/lib/spaces/handle-actions'
import { asFoundingYearPlan, foundingYearOpen } from '@/lib/billing/founding-year'
import { isMegaThemeId } from '@/lib/theme/mega-theme'
import { slugify } from '@/lib/utils'
import { startSpaceLoadoutCheckout } from '@/app/(main)/spaces/[slug]/settings/billing/actions'
import { type ActionResult, fail, isError, ok } from '@/lib/action-result'
import {
  FOUNDER_PAY_FIRST_KEY,
  guestSignInAllowed,
  looksLikeEmail,
  readFounderPayFirst,
  placeholderSpaceName,
  placeholderHandle,
} from './pay-first'

type Period = 'year' | 'month'

/** The Space this person's pay-first checkout runs on: the placeholder they already have, the one Space they own,
 *  or a new placeholder. Someone who runs several Spaces picks one on the plan page instead. */
async function founderSpace(profileId: string, plan: string, period: Period, guest = false): Promise<ActionResult<{ slug: string }>> {
  const operated = await listOperatedSpaces(profileId)
  if (operated.length > 1) return fail('You run more than one Space. Pick the one this is for on its Billing page.')
  if (operated.length === 1) return ok({ slug: operated[0].slug })

  const db = createAdminClient()
  const { data: me } = await db.from('profiles').select('display_name').eq('id', profileId).maybeSingle()
  const name = placeholderSpaceName((me as { display_name?: string | null } | null)?.display_name ?? null)
  // A random tail keeps the handle free on the first try nearly always; three tries cover the rest.
  for (let attempt = 0; attempt < 3; attempt++) {
    const slug = placeholderHandle(slugify(name), crypto.randomUUID().slice(0, 4))
    const made = await createSpace({ type: 'business', name, slug, visibility: 'private', plan, planPeriod: period, stayOnPage: true })
    if (made && 'data' in made && made.data) {
      const space = await getSpaceBySlug(made.data.slug)
      if (space) await patchSpacePreferences(space.id, { [FOUNDER_PAY_FIRST_KEY]: { plan, period, setupDone: false, guest } })
      return ok({ slug: made.data.slug })
    }
    if (made && isError(made) && !/taken/i.test(made.error)) return fail(made.error)
  }
  return fail('We could not start your Space. Try again.')
}

/** Start the Founding Year checkout before any setup. Hands back the on-page session (or a hosted URL) and the
 *  handle of the Space it pays for, so the page can send the person to that Space's welcome step once paid. */
export async function startFounderCheckout(input: {
  plan: string
  period?: string
  forceHosted?: boolean
}): Promise<ActionResult<{ slug: string; clientSecret?: string; url?: string; sessionId?: string }>> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to claim your Founding Year.')
  return founderCheckoutFor(profileId, input, false)
}

async function founderCheckoutFor(
  profileId: string,
  input: { plan: string; period?: string; forceHosted?: boolean },
  guest: boolean,
): Promise<ActionResult<{ slug: string; clientSecret?: string; url?: string; sessionId?: string }>> {
  const plan = asFoundingYearPlan(input.plan)
  if (!plan) return fail('Pick Business or Collective.')
  if (!foundingYearOpen()) return fail('The Founding Year has closed. The regular plans are on the pricing page.')
  const period: Period = input.period === 'month' ? 'month' : 'year'

  const space = await founderSpace(profileId, plan, period, guest)
  if (isError(space)) return space
  const checkout = await startSpaceLoadoutCheckout(space.data.slug, { plan, interval: period, forceHosted: input.forceHosted === true })
  if (isError(checkout)) return checkout
  // The start of the Founding Year funnel, so starts read against commerce.purchase (owner audit 2026-12-16). Never
  // worth failing a checkout for.
  await import('@/lib/analytics/track')
    .then(({ track }) => track('commerce.checkout_started', { kind: 'founding_year', plan, period }, profileId))
    .catch(() => null)
  // Both session shapes pass through: the on-page form's secret, or the hosted URL when the form cannot be offered.
  return ok({ slug: space.data.slug, clientSecret: checkout.data.clientSecret, url: checkout.data.url, sessionId: checkout.data.sessionId })
}

// ── EMAIL, THEN CARD (owner card 2026-12-16 "Move the code after payment") ──────────────────────────────────────────
//
// A visitor gives an email and goes straight to the card. The account is made for that address, signed in only for
// the length of this one call so the existing, caller-bound steps (createSpace, the Space plan checkout) run as it,
// and signed out again before the answer goes back: the browser holds no session until the card is paid. Once paid,
// finishFounderGuest signs the buyer in from the paid session (guestSignInAllowed: a guest placeholder not yet used,
// a complete and recent session, the address Stripe charged equal to the account's). The sign-in code still comes
// first for an address that already has an account, so a payment can never open someone else's.
//
// authz-ok: the public front door, throttled per IP and per address; the bot check token is required while it is on.
export async function startFounderGuestCheckout(input: {
  plan: string
  period?: string
  email: string
  captchaToken?: string
  forceHosted?: boolean
}): Promise<ActionResult<{ slug?: string; clientSecret?: string; url?: string; sessionId?: string; needsCode?: boolean }>> {
  if (await getMyProfileId()) return startFounderCheckout(input)
  const email = (input.email ?? '').trim().toLowerCase()
  if (!looksLikeEmail(email)) return fail('Enter the email you want your receipt and your Space on.')
  if (!asFoundingYearPlan(input.plan)) return fail('Pick Business or Collective.')
  if (!foundingYearOpen()) return fail('The Founding Year has closed. The regular plans are on the pricing page.')
  if (botCheckMissing(input.captchaToken?.trim() || undefined)) return fail('One moment, we are checking this is a person. Try again.')
  const h = await headers()
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown'
  if (!(await rateLimitOk('founder:guest-ip', ip, 6, '10 m', { whenUnconfigured: 'allow' }))) return fail('Too many tries. Please wait a few minutes.')
  if (!(await rateLimitOk('founder:guest-email', email, 4, '10 m', { whenUnconfigured: 'allow' }))) return fail('Too many tries. Please wait a few minutes.')

  const admin = createAdminClient()
  const mint = () => admin.auth.admin.generateLink({ type: 'magiclink', email })
  let { data: link } = await mint()
  const existing = link?.user as { user_metadata?: Record<string, unknown> } | undefined
  // An account that is not one of our own unpaid guest starts signs in with the code first, as before.
  if (existing && existing.user_metadata?.founder_guest !== true) return ok({ needsCode: true })
  if (!link?.properties?.hashed_token) {
    const made = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { founder_guest: true } })
    if (made.error) return ok({ needsCode: true })
    ;({ data: link } = await mint())
  }
  const tokenHash = link?.properties?.hashed_token
  if (!tokenHash) return ok({ needsCode: true })

  const supabase = await createClient()
  const { error: verifyErr } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'email' })
  if (verifyErr) return ok({ needsCode: true })
  try {
    const profileId = await getMyProfileId()
    if (!profileId) return ok({ needsCode: true })
    return await founderCheckoutFor(profileId, input, true)
  } finally {
    // Signed out before the answer leaves: the browser holds no session until the card is paid.
    await supabase.auth.signOut({ scope: 'local' }).catch(() => null)
  }
}

/** After the card is paid: settle the plan, then sign the buyer in from the paid session (once) and hand back where
 *  to go next. A signed-in buyer only settles. */
// authz-ok: the paid Checkout Session id is the bearer, and guestSignInAllowed checks it against the Space's own guest
// marker and owner before anyone is signed in; the marker is cleared on first use. Throttled per IP.
export async function finishFounderGuest(sessionId: string): Promise<ActionResult<{ next: string }>> {
  if (!sessionId || !sessionId.startsWith('cs_') || !stripe) return fail('Not a checkout session.')
  const h = await headers()
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown'
  if (!(await rateLimitOk('founder:guest-finish', ip, 20, '10 m', { whenUnconfigured: 'allow' }))) return fail('Too many tries. Please wait a few minutes.')

  await recordSpacePlanFromSessionId(sessionId).catch(() => false)
  const session = (await stripe.checkout.sessions.retrieve(sessionId).catch(() => null)) as {
    status?: string | null
    created?: number
    metadata?: Record<string, string> | null
    customer_email?: string | null
    customer_details?: { email?: string | null } | null
  } | null
  const spaceId = session?.metadata?.space_id
  if (!session || !spaceId) return fail('We could not find that payment.')
  const space = await getSpaceById(spaceId)
  if (!space) return fail('We could not find that Space.')
  const welcome = `/spaces/${space.slug}/welcome`
  if (await getMyProfileId()) return ok({ next: welcome })

  const marker = readFounderPayFirst(space.preferences)
  const admin = createAdminClient()
  const { data: owner } = await admin.from('profiles').select('auth_user_id').eq('id', space.ownerProfileId ?? '').maybeSingle()
  const authUserId = (owner as { auth_user_id?: string | null } | null)?.auth_user_id ?? null
  const { data: user } = authUserId ? await admin.auth.admin.getUserById(authUserId) : { data: null }
  const ownerEmail = user?.user?.email ?? null
  const allowed = guestSignInAllowed({
    marker,
    sessionStatus: session.status,
    sessionCreatedUnix: session.created,
    nowUnix: Math.floor(Date.now() / 1000),
    paidEmail: session.customer_details?.email ?? session.customer_email,
    ownerEmail,
  })
  // Not allowed (already used, too old, a different address): the welcome page asks them to sign in, which sends the code.
  if (!allowed || !ownerEmail || !marker) return ok({ next: welcome })

  // One use: clear the marker first, so a replayed session id can never sign anyone in again.
  await patchSpacePreferences(space.id, { [FOUNDER_PAY_FIRST_KEY]: { ...marker, guest: false } })
  const { data: link } = await admin.auth.admin.generateLink({ type: 'magiclink', email: ownerEmail })
  const tokenHash = link?.properties?.hashed_token
  if (!tokenHash) return ok({ next: welcome })
  const supabase = await createClient()
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'email' })
  if (error) return ok({ next: welcome })
  await admin.auth.admin.updateUserById(authUserId as string, { user_metadata: { founder_guest: false } }).catch(() => null)
  const { destination } = await finishSignIn(supabase, welcome).catch(() => ({ destination: welcome }))
  const { sendFounderWelcomeEmail } = await import('@/lib/email')
  await sendFounderWelcomeEmail({ to: ownerEmail, welcomeUrl: `${SITE_URL}${welcome}` }).catch(() => null)
  return ok({ next: destination })
}

/** The optional step after paying: a business name, the one line on what they offer, and a look. Every field may be
 *  left blank (owner 2026-12-16: the setup call does the rest). A name also takes a matching handle when one is free,
 *  and lists the Space in the directory; without a name the placeholder stays private. */
export async function saveFounderSetup(input: {
  spaceId: string
  name?: string | null
  offer?: string | null
  theme?: string | null
}): Promise<ActionResult<{ slug: string }>> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to set up your Space.')
  const space = await getSpaceById(input.spaceId)
  if (!space) return fail('Space not found.')
  const caps = await getSpaceCapabilities(space, profileId)
  if (!caps.isAdmin) return fail('Only the owner can set up this Space.')

  const name = (input.name ?? '').replace(/\s+/g, ' ').trim()
  if (name.length > 200) return fail('That name is too long. Keep it under 200 characters.')
  const offer = (input.offer ?? '').replace(/\s+/g, ' ').trim()
  if (offer.length > 160) return fail('Keep what you offer to one short line.')

  if (input.theme) {
    if (!isMegaThemeId(input.theme)) return fail('Choose one of the themes.')
    const { applyMegaTheme } = await import('@/lib/theme/apply-mega-theme')
    const applied = await applyMegaTheme(space.id, input.theme)
    if (!applied.ok) return fail(applied.error)
  }

  let slug = space.slug
  if (name) {
    // A handle that matches the name when it is free; a taken one keeps the placeholder handle, which they can change in Settings.
    const wanted = slugify(name).slice(0, 40).replace(/-+$/, '')
    if (wanted.length >= 2 && wanted !== space.slug) {
      const renamed = await changeSpaceHandle(space.id, wanted)
      if (!isError(renamed)) slug = renamed.data.slug
    }
  }

  if (name || offer) {
    const profile = await updateSpaceProfile(space.id, {
      ...(name ? { brandName: name, visibility: 'network' as const } : {}),
      ...(offer ? { tagline: offer } : {}),
    })
    if (isError(profile)) return profile
  }
  if (name) {
    const db = createAdminClient() as unknown as { from: (t: string) => { update: (p: Record<string, unknown>) => { eq: (c: string, v: string) => Promise<{ error: unknown }> } } }
    await db.from('spaces').update({ name }).eq('id', space.id)
  }
  const marker = readFounderPayFirst(space.preferences)
  if (marker) await patchSpacePreferences(space.id, { [FOUNDER_PAY_FIRST_KEY]: { ...marker, setupDone: true } })
  return ok({ slug })
}
