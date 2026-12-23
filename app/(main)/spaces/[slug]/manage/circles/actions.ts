'use server'

// The Space's own Circles (ADR-842): create one under the Space, and start a Run of a Journey
// the Space offers. A Space Circle is where the Space's people move through a program together;
// the Run is that Circle going through one Journey (ADR-252).
//
// Every action re-resolves the Space and the caller's standing on it server-side. The Run start
// delegates to startJourneyRunAction, which owns the WHO and WHAT gates (lib/journeys/run-gate),
// so this surface never becomes a second authority on who may run what.

import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { ok, fail, isError, type ActionResult } from '@/lib/action-result'
import { createBlankCircleDraft } from '@/lib/circles/draft'
import { proposeAndConfirmCreate } from '@/lib/ai/vera/create-entity'
import { transferCircle, type TransferTarget } from '@/lib/circles/transfer'
import { listCirclesHostedBy } from '@/lib/circles/store'
import { offerCircleToPerson, cancelCircleOffer } from '@/lib/circles/handoff'
import { listManagedSpaces } from '@/lib/spaces/managed'
import type { RunEndState } from '@/lib/journeys/runs'
import { startJourneyRunAction, endJourneyRunAction } from '@/app/(main)/journeys/run-actions'
import { checkSpaceCircleMeter } from '@/lib/spaces/counted-meters'
import { CircleCapacityError, SPACE_CIRCLES_FULL_MESSAGE } from '@/lib/circles/capacity'

/** Every surface a change here shows up on. The console is the one being edited; the PUBLIC Circles
 *  tab lists the same circles to visitors AND, since LIVE-523, leads with the Space Circle's feed,
 *  so turning the hub on or off has to reach it; and the profile Home carries both the teaser block
 *  and the hero's "Circles" stat, so a create / move / archive that skipped it left a stale count on
 *  the page most people actually land on.
 *
 *  The former `/spaces/<slug>/discussion` entry is gone with the row it served (LIVE-523,
 *  ADR-1534). That segment is now a permanentRedirect, so revalidating it refreshed nothing: the
 *  conversation renders on the Circles tab above, which this function was already reaching. Dead
 *  rather than broken, and removed so the list keeps naming only surfaces that actually render. */
function revalidateSpaceCircles(slug: string) {
  revalidatePath(`/spaces/${slug}/manage/circles`)
  revalidatePath(`/spaces/${slug}/circles`)
  revalidatePath(`/spaces/${slug}`)
}

/** The one door: the caller must edit this Space. Returns the space id, or the message to show. */
async function requireSpaceEditor(
  slug: string,
): Promise<{ spaceId: string; profileId: string } | string> {
  const caller = await getCallerProfile()
  if (!caller) return 'Sign in first.'
  const space = await getVisibleSpaceBySlug(slug, caller.id)
  if (!space) return 'Space not found.'
  const caps = await getSpaceCapabilities(space, caller.id)
  if (!caps.canEditProfile) return 'Only the space team can do that.'
  return { spaceId: space.id, profileId: caller.id }
}

/**
 * Create a Circle that belongs to this Space. It starts as a DRAFT the same way every other new
 * Circle does, so the team can shape it before anyone sees it; the only difference is the
 * space_id stamp, which is what makes it the Space's Circle rather than a member's own.
 */
export async function createSpaceCircleAction(
  slug: string,
  name: string,
  /** One key per press of Create (the console makes it). The same key sent again, after a lost
   *  answer or a double tap, returns the Circle the first attempt made. */
  requestKey?: string,
): Promise<ActionResult<{ circleSlug: string }>> {
  const gate = await requireSpaceEditor(slug)
  if (typeof gate === 'string') return fail(gate)

  const clean = name.trim()
  if (!clean) return fail('Give the circle a name first.')
  if (clean.length > 120) return fail('That name is too long. Keep it under 120 characters.')

  // Circles per Space (space_circles, LIVE-750). The Space Circle is one of them. This is the early,
  // plain refusal. The count that DECIDES is taken again under the Space's lock, in the same
  // database call as the insert (lib/circles/capacity.ts), so two people cannot take the last place.
  // A full Space still lets a keyed request through to that call, where a retry of a request that
  // already took its place gets its Circle back and anything new is refused.
  const key = typeof requestKey === 'string' && /^[A-Za-z0-9-]{8,80}$/.test(requestKey) ? `space-circle:${gate.spaceId}:${requestKey}` : null
  const meter = await checkSpaceCircleMeter(gate.spaceId)
  if (!meter.ok && !key) return fail(meter.error)

  // THE GOVERNED WRITE (ADR-988, ADR-1249). The team named the Circle and tapped Create, so one
  // call proposes, claims and commits, and the audit row is written. The writer and its input are
  // unchanged; the layer's own refusals surface as their plain sentence, and a writer failure
  // keeps the generic line this action always returned.
  const res = await proposeAndConfirmCreate({
    entity: 'circle',
    draft: { name: clean },
    spaceId: gate.spaceId,
    rationale: 'Space Circles console: the team named a Circle and tapped Create.',
    commit: async () => {
      try {
        return await createBlankCircleDraft({ profileId: gate.profileId, name: clean, spaceId: gate.spaceId, requestKey: key, spaceFull: !meter.ok })
      } catch (err) {
        if (err instanceof CircleCapacityError) {
          const full = meter.ok ? await checkSpaceCircleMeter(gate.spaceId) : meter
          throw new Error(full.ok ? SPACE_CIRCLES_FULL_MESSAGE : full.error)
        }
        throw new Error('Could not create that circle. Please try again.')
      }
    },
  })
  if ('error' in res) return fail(res.error)
  revalidateSpaceCircles(slug)
  return ok({ circleSlug: res.data.slug })
}

/**
 * Start a Run: this Space's Circle takes on one of the Space's Journeys. Delegates to the shared
 * Run action, which re-checks that the caller may run this Circle and that the Journey is one
 * this Space offers.
 */
export async function startSpaceCircleRunAction(
  slug: string,
  input: { circleId: string; planId: string; kickoffAt?: string | null; journeyTitle?: string },
): Promise<ActionResult<{ runId: string }>> {
  const gate = await requireSpaceEditor(slug)
  if (typeof gate === 'string') return fail(gate)

  const res = await startJourneyRunAction({
    planId: input.planId,
    circleId: input.circleId,
    kickoffAt: input.kickoffAt ?? null,
    journeyTitle: input.journeyTitle,
  })
  if (!isError(res)) revalidateSpaceCircles(slug)
  return res
}

/**
 * End a Run from the Space surface: finished, or called off. Delegates to the shared Run action,
 * which re-checks that the caller may act on this Run's Circle.
 */
export async function endSpaceCircleRunAction(
  slug: string,
  input: { runId: string; state: RunEndState },
): Promise<ActionResult<void>> {
  const gate = await requireSpaceEditor(slug)
  if (typeof gate === 'string') return fail(gate)

  const res = await endJourneyRunAction({ runId: input.runId, state: input.state })
  if (!isError(res)) revalidateSpaceCircles(slug)
  return res
}

/**
 * Move a Circle out of this Space: to another Space the caller helps run, or to the caller as
 * their own Circle (ADR-843). The gate in lib/circles/transfer is the authority on both sides.
 */
export async function transferSpaceCircleAction(
  slug: string,
  input: { circleId: string; target: TransferTarget },
): Promise<ActionResult<void>> {
  const gate = await requireSpaceEditor(slug)
  if (typeof gate === 'string') return fail(gate)

  const res = await transferCircle(input.circleId, input.target, gate.profileId)
  if (!res.ok) return fail(res.reason || 'Could not move that circle.')

  revalidateSpaceCircles(slug)
  if (res.slug) revalidatePath(`/circles/${res.slug}`)
  return ok()
}

/**
 * The Spaces this caller could move a Circle INTO: the ones they help run, minus this one. Read
 * by the transfer control so the picker only ever offers destinations the gate will accept.
 */
export async function listTransferTargetsAction(
  slug: string,
): Promise<ActionResult<{ id: string; name: string; slug: string }[]>> {
  const gate = await requireSpaceEditor(slug)
  if (typeof gate === 'string') return fail(gate)

  // listManagedSpaces is already scoped to the CALLER (owner or active editor+), so the picker
  // can only ever offer destinations the transfer gate will accept.
  const mine = await listManagedSpaces()
  return ok(
    mine
      .filter((s) => s.id !== gate.spaceId && s.type !== 'root')
      .map((s) => ({ id: s.id, name: s.name, slug: s.slug })),
  )
}

/**
 * Attach a Circle to this Space (ADR-857): the inbound twin of transferSpaceCircleAction. The
 * caller must edit THIS Space (the destination) and hold authority over the circle's source —
 * host of a personal Circle, or steward of the Space that owns it today. Both facts are the
 * transfer gate's to decide (lib/circles/transfer, ADR-843); this surface adds nothing to it.
 * On success the circle's events land on this Space's calendar too (the transfer restamps them).
 */
export async function attachCircleToSpaceAction(
  slug: string,
  circleId: string,
): Promise<ActionResult<void>> {
  const gate = await requireSpaceEditor(slug)
  if (typeof gate === 'string') return fail(gate)

  const res = await transferCircle(circleId, { kind: 'space', spaceId: gate.spaceId }, gate.profileId)
  if (!res.ok) return fail(res.reason || 'Could not attach that circle.')

  revalidateSpaceCircles(slug)
  if (res.slug) revalidatePath(`/circles/${res.slug}`)
  return ok()
}

/**
 * The Circles this caller could attach to this Space: ones they HOST that do not already live
 * here. The transfer gate remains the authority on the write; this read only shapes the picker,
 * mirroring listTransferTargetsAction's contract of never offering what the gate would refuse.
 */
export async function listAttachableCirclesAction(
  slug: string,
): Promise<ActionResult<{ id: string; name: string; slug: string }[]>> {
  const gate = await requireSpaceEditor(slug)
  if (typeof gate === 'string') return fail(gate)

  const circles = await listCirclesHostedBy(gate.profileId)
  return ok(
    circles
      .filter((c) => c.space_id !== gate.spaceId)
      .map((c) => ({ id: c.id, name: c.name, slug: c.slug })),
  )
}

/**
 * Hand this Space's Circle to another person (ADR-845). Nothing moves yet: it creates a pending
 * offer they accept or decline, because a Circle carries members and cannot be pushed onto someone
 * who never agreed to it.
 */
export async function offerSpaceCircleAction(
  slug: string,
  input: { circleId: string; toProfileId: string },
): Promise<ActionResult<void>> {
  const gate = await requireSpaceEditor(slug)
  if (typeof gate === 'string') return fail(gate)

  const res = await offerCircleToPerson(input.circleId, input.toProfileId, gate.profileId)
  if (!res.ok) return fail(res.reason || 'Could not send that handoff.')
  revalidateSpaceCircles(slug)
  return ok()
}

/** Take back a pending handoff before it is answered. */
export async function cancelSpaceCircleOfferAction(
  slug: string,
  offerId: string,
): Promise<ActionResult<void>> {
  const gate = await requireSpaceEditor(slug)
  if (typeof gate === 'string') return fail(gate)

  const res = await cancelCircleOffer(offerId, gate.profileId)
  if (!res.ok) return fail(res.reason || 'Could not cancel that handoff.')
  revalidateSpaceCircles(slug)
  return ok()
}
