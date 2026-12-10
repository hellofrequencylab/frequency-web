// STEP 1, THE SPOTLIGHT (VLS-07), the IO half. Makes the free Space behind the Spotlight (the same provisioning the
// create wizard runs), writes and publishes the Space Spotlight, and records the step. Server-only. Called by the
// step's own server action after it has checked the switch and the signed-in owner. The Space is read and its
// Spotlight node patched through lib/spaces/store.ts, the one module that already holds the service-role client for
// `spaces` (which has no update policy), so this file adds no RLS bypass of its own. Idempotent: a launch that already has its Space reuses it, so a second tap never makes a second.

import { planIntentCarry } from '@/lib/create-space/plan-intent-io'
import { revalidatePath } from 'next/cache'
import { isRedirectError } from 'next/dist/client/components/redirect-error'
import { hasNativeNodeStorage } from '@/lib/entity-blocks/legacy-write-guard'
import { nextSpotlightPreferences } from '@/lib/spaces/spotlight'
import { kitAccentFill } from '@/lib/create-space/preview-site'
import { nicheModeChoice } from '@/lib/create-space/niche-choices'
import { resolveOnboardingNicheSeed } from '@/lib/create-space/niche-choices.server'
import { createSpace, type CreateSpaceInput } from '@/lib/spaces/provision'
import type { SpaceCreateRefusal } from '@/lib/pricing/space-limits'
import { getSpaceById, getSpaceBySlug, patchSpacePreferences } from '@/lib/spaces/store'
import { recordLaunchEvent } from './events'
import type { LaunchSnapshot } from './state'
import { readCarry, type LaunchCarry } from './carry'
import { holdFor } from '@/lib/create-space/handoff'
import { carriedCoverUrl } from './carry-pictures'
import { SITE_URL } from '@/lib/site'
import { handleCandidate, publishedSpotlightPreferences, type SpotlightAnswers } from './spotlight-step'
import { attachSpace, markStepPublished } from './store'

const HANDLE_TRIES = 4

/** Make the Space through createSpace, the one provisioning path (every guard, the governed write and the birth).
 *  createSpace ends by redirecting the owner to the Space's setup, which throws; that throw is the signal that it
 *  succeeded, so it is caught here and the Space read back by its handle and checked to be this person's. Any other
 *  throw is not ours to swallow. A returned value is createSpace's own failure line. */
export async function makeSpace(profileId: string, input: CreateSpaceInput): Promise<{ spaceId: string } | { error: string } | SpaceCreateRefusal> {
  try {
    const res = await createSpace(input)
    // A refusal that names a door (a new Space after the beta needs Crew, LIVE-2902) keeps it, so /launch can link it.
    if (res && 'href' in res) return { error: res.error, href: res.href }
    return { error: res && 'error' in res ? res.error : 'We could not make your Space. Try again.' }
  } catch (err) {
    if (!isRedirectError(err)) throw err
    const space = await getSpaceBySlug(input.slug)
    return space && space.ownerProfileId === profileId ? { spaceId: space.id } : { error: 'We could not make your Space. Try again.' }
  }
}

/** Make the Space (or reuse this launch's), publish its Spotlight, and mark the step. The handle is the person's
 *  name, or the one a visitor claimed on /create-a-space (`carry`); a taken one is retried with a suffix. The Theme Kit
 *  and the accent they picked dress the new Space (the accent becomes its brand colour, which the Space page, this
 *  Spotlight and the website all wear). Returns the Space's handle, or the line to show. */
export async function publishSpotlightStep(profileId: string, launch: LaunchSnapshot, answers: SpotlightAnswers, held: LaunchCarry = {}): Promise<{ slug: string } | { error: string } | SpaceCreateRefusal> {
  // What the launch's own saved builder draft carries (LIVE-3342): the handle they claimed, their town, phone, photo picks
  // and host name. The browser hold says the same while it lasts, and wins; the draft is the copy that survives a sign-in
  // on another device or a cleared cookie, so the Space is still made from what they built. Both publish buttons come here.
  const draft = launch.resume?.draft
  const carry: LaunchCarry = { ...(draft && draft.name.trim() ? readCarry(holdFor(draft).answers.spotlight) : {}), ...held }
  let space = launch.spaceId ? await getSpaceById(launch.spaceId) : null

  if (!space) {
    const seed = resolveOnboardingNicheSeed(launch.resume?.niche ?? launch.niche, launch.resume?.modeHint)
    const mode = nicheModeChoice(seed?.mode ?? launch.resume?.modeHint)
    // The paid plan a /pricing card named (SCAN-1362), kept in its own cookie: createSpace stores it as planIntent, so
    // /launch can offer that plan's billing page. The callers clear the cookie once the Space exists.
    const plan = await planIntentCarry()
    let last = 'We could not make your Space. Try again.'
    for (let attempt = 0; attempt < HANDLE_TRIES && !space; attempt++) {
      const made = await makeSpace(profileId, { type: mode?.type ?? 'business', ...(mode ? { modeVariant: mode.variant } : {}), name: answers.name, slug: handleCandidate(answers.name, attempt, carry.handle), niche: seed?.niche ?? launch.niche, intents: launch.resume?.goals ?? launch.intents, theme: carry.theme, accent: kitAccentFill(carry.theme, carry.accent), tagline: answers.line || carry.line, city: carry.where, coverImageUrl: carriedCoverUrl(carry, SITE_URL), phone: carry.phone, hostName: carry.host, ...plan })
      if ('error' in made) {
        last = made.error
        if ('href' in made) return made
        if (!/already taken/i.test(made.error)) return { error: made.error }
        continue
      }
      space = await getSpaceById(made.spaceId)
      if (space) await attachSpace(launch, space.id)
      // The new Space reaches Frequency's own Deals (LIVE-3344): a deal for the owner and a to-do to say hi. Best-effort.
      if (space) await (await import('@/lib/crm/creator-deal')).onSpaceLaunched({ profileId, spaceName: space.brandName || space.name, spaceSlug: space.slug }).catch(() => {})
    }
    if (!space) return { error: last }
  }

  const current = space.preferences && typeof space.preferences === 'object' && !Array.isArray(space.preferences) ? (space.preferences as Record<string, unknown>) : {}
  // A Spotlight the person arranged in the editor (a native node document) is not rewritten from here: the launch
  // only keeps it published, so it never overwrites work it cannot read back.
  const { spotlight } = hasNativeNodeStorage((current.spotlight as { layout?: unknown } | undefined)?.layout) ? nextSpotlightPreferences(current, { published: true }) : publishedSpotlightPreferences(current, answers)
  if (!(await patchSpacePreferences(space.id, { spotlight }))) return { error: 'We made your Space but could not publish the Spotlight. Try again.' }

  revalidatePath(`/spaces/${space.slug}/spotlight`)
  await markStepPublished(launch, 'spotlight', space.slug)
  await recordLaunchEvent(profileId, { type: 'step_published', launchId: launch.id, step: 'spotlight' })
  return { slug: space.slug }
}
