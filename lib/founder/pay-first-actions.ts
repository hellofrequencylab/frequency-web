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

import { getMyProfileId } from '@/lib/auth'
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
import { FOUNDER_PAY_FIRST_KEY, readFounderPayFirst, placeholderSpaceName, placeholderHandle } from './pay-first'

type Period = 'year' | 'month'

/** The Space this person's pay-first checkout runs on: the placeholder they already have, the one Space they own,
 *  or a new placeholder. Someone who runs several Spaces picks one on the plan page instead. */
async function founderSpace(profileId: string, plan: string, period: Period): Promise<ActionResult<{ slug: string }>> {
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
      if (space) await patchSpacePreferences(space.id, { [FOUNDER_PAY_FIRST_KEY]: { plan, period, setupDone: false } })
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
  const plan = asFoundingYearPlan(input.plan)
  if (!plan) return fail('Pick Business or Collective.')
  if (!foundingYearOpen()) return fail('The Founding Year has closed. The regular plans are on the pricing page.')
  const period: Period = input.period === 'month' ? 'month' : 'year'

  const space = await founderSpace(profileId, plan, period)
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
