import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { getRootSpaceId } from '@/lib/crm/import/store'
import { captureLead } from '@/lib/crm/lead-capture'
import { createDealForCapturedLead } from '@/lib/crm/lead-deal'
import { resolveOwner } from '@/lib/crm/lead-notify'
import { CREATOR_CALL_SERVICE_ID, CREATOR_CALL_SPACE_SLUG, walkthroughServiceId } from '@/lib/events/creator-call'
import { stopDripEnrollments } from '@/lib/spaces/drip-enroll'
import {
  CREATOR_CALL_TODO_PREFIX,
  REACH_OUT_TODO_PREFIX,
  type CreatorCallOutcome,
  nextMorningPacific,
  outcomeTodoTitle,
  reachOutDueAt,
  reachOutTodoTitle,
  type CreatorStage,
  creatorCallTodoTitle,
  movesForward,
  pickCreatorStage,
} from './creator-deal-core'
import { OPEN_TASK_STATUSES } from '@/lib/crm/tasks-core'

// CREATOR DEALS, THE WRITES (LIVE-2690, deals flow plan 2026-12-01).
//
// A creator deal lives on Frequency's own (root) pipeline and its goal is a booked free 15-minute walkthrough.
// Owner card 2026-12-01 23:52Z: the call's host holds the deal once it is booked; Daniel holds it before.
//
// authz-delegated: nothing here takes a Space or a deal id from a person. Every write is bound to the
// root Space, and the only input is a booking id a booking path has just placed.
// Everything is BEST-EFFORT: a booking never fails because its deal could not move.

type Loose = {
  from: (t: string) => {
    select: (c: string) => Q
    update: (row: Record<string, unknown>) => Q
    insert: (rows: Record<string, unknown>[]) => Promise<{ error: unknown }>
  }
}
type Q = {
  select: (cols: string) => Q
  eq: (k: string, v: string) => Q
  in: (k: string, v: readonly string[]) => Q
  is: (k: string, v: null) => Q
  like: (k: string, v: string) => Q
  order: (k: string, o: { ascending: boolean }) => Q
  limit: (n: number) => Q
  maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error?: unknown }>
  then: Promise<{ data: Record<string, unknown>[] | null; error?: unknown }>['then']
}

const db = () => createAdminClient() as unknown as Loose

/** The open deal this contact already has on the root pipeline, else null. */
async function openCreatorDeal(spaceId: string, contactId: string): Promise<{ id: string; stageId: string | null; ownerId: string | null } | null> {
  try {
    const { data } = await db()
      .from('crm_deals')
      .select('id, stage_id, owner_id')
      .eq('space_id', spaceId)
      .eq('contact_id', contactId)
      .eq('status', 'open')
      .order('created_at', { ascending: true })
      .limit(1)
    const row = data?.[0]
    return row ? { id: String(row.id), stageId: (row.stage_id as string) ?? null, ownerId: (row.owner_id as string) ?? null } : null
  } catch {
    return null
  }
}

/** Move a deal to a creator stage when that is a step forward. Optionally hand it to `ownerId`. */
async function moveCreatorDeal(
  spaceId: string,
  deal: { id: string; stageId: string | null },
  which: CreatorStage,
  ownerId?: string | null,
): Promise<boolean> {
  try {
    const { data: stages } = await db().from('crm_stages').select('id, name, kind, sort_order').eq('space_id', spaceId)
    const list = (stages ?? []) as { id: string; name: string; kind: string; sort_order: number | null }[]
    const target = pickCreatorStage(list, which)
    const row: Record<string, unknown> = {}
    if (target && movesForward(list, deal.stageId, target)) row.stage_id = target.id
    if (ownerId) row.owner_id = ownerId
    if (!Object.keys(row).length) return false
    row.updated_at = new Date().toISOString()
    await db().from('crm_deals').update(row).eq('id', deal.id).eq('space_id', spaceId)
    // The deal's project follows its holder (LIVE-2691), so Projects and Today name the same person.
    if (ownerId) {
      await db()
        .from('space_plans')
        .update({ owner_profile_id: ownerId })
        .eq('space_id', spaceId)
        .eq('deal_id', deal.id)
        .is('archived_at', null)
    }
    return 'stage_id' in row
  } catch {
    return false
  }
}

/** Who holds a creator deal before a call has a host: the walkthrough's first listed rep (Daniel), else the
 *  call Space's owner. The Frequency Space has no owner, so the rep list is the answer there (LIVE-2849). */
export async function callSpaceOwner(): Promise<string | null> {
  try {
    const { data: reps } = await db()
      .from('space_service_type_hosts')
      .select('profile_id')
      .eq('service_type_id', CREATOR_CALL_SERVICE_ID)
      .order('sort_order', { ascending: true })
      .limit(1)
    const first = (reps?.[0]?.profile_id as string) || null
    if (first) return first
    const { data } = await db().from('spaces').select('owner_profile_id').eq('slug', CREATOR_CALL_SPACE_SLUG).maybeSingle()
    return (data?.owner_profile_id as string) ?? null
  } catch {
    return null
  }
}

/**
 * Someone picked a walkthrough time as a guest (LIVE-2844). The booking itself waits for the confirm link,
 * but the person does not: their root contact and an open deal (at the first stage, source creator_call)
 * land now, with where they came from (utm, channel), so a guest who never clicks the confirm email is
 * still a Deal someone can write to. Confirming later moves the same deal to Call booked
 * (onCreatorCallBooked). Any other service is ignored. Never throws.
 */
export async function onCreatorCallHeld(input: {
  serviceTypeId: string | null
  email: string
  name: string | null
  acquisition?: Record<string, unknown> | null
}): Promise<{ dealId: string | null }> {
  const out = { dealId: null as string | null }
  try {
    // BOOK-033: the 30 and 90 minute walkthroughs are the walkthrough here too.
    const serviceTypeId = walkthroughServiceId(input.serviceTypeId)
    if (serviceTypeId !== CREATOR_CALL_SERVICE_ID) return out
    const spaceId = await getRootSpaceId()
    if (!spaceId) return out
    // LIVE-2938: picking a time is a yes, so the founder outreach drip stops now, not only once they confirm
    // (a "grab any 15 minutes" follow-up to someone who just picked a time reads as a robot).
    await stopDripEnrollments({ spaceId, email: input.email, reason: 'booked' })
    const captured = await captureLead({
      spaceId,
      door: 'website_booking',
      email: input.email,
      displayName: input.name,
      label: 'Picked a walkthrough time',
      channel: 'system',
      metadata: { source: 'creator_call_hold', ...(input.acquisition ? { acquisition: input.acquisition } : {}) },
    })
    if (!captured) return out
    const open = await openCreatorDeal(spaceId, captured.contactId)
    out.dealId =
      open?.id ??
      (await createDealForCapturedLead({
        spaceId,
        contactId: captured.contactId,
        displayName: input.name,
        email: input.email,
        source: 'creator_call',
        ownerId: await callSpaceOwner(),
      }))
  } catch {
    /* best-effort: the hold already stands */
  }
  return out
}

/**
 * A creator call was booked (by the link, by Vera, or moved to a new time). Find the booker's deal on
 * Frequency's pipeline, or open one, move it to Call booked, hand it to the call's host, and put one
 * to-do on the deal at the call's time so it shows in Today and on the calendar. A moved booking moves
 * the same to-do. Any other service is ignored. Never throws.
 */
export async function onCreatorCallBooked(bookingId: string): Promise<{ dealId: string | null }> {
  const out = { dealId: null as string | null }
  try {
    const { data: b } = await db()
      .from('space_bookings')
      .select('id, service_type_id, member_profile_id, guest_name, guest_email, starts_at, host_profile_id')
      .eq('id', bookingId)
      .maybeSingle()
    if (!b || walkthroughServiceId(b.service_type_id) !== CREATOR_CALL_SERVICE_ID) return out
    // ANALYTICS-CLEANUP (12-09): the walkthrough is the main host conversion, so it is its own GA4 key event.
    // One per booking (a move re-runs this seam), joined to the booker's browser session when the cookie is readable.
    await import('@/lib/analytics/track')
      .then(async ({ track }) => {
        const { readGaIdentity } = await import('@/lib/analytics/ga-client-id')
        const member = b.member_profile_id ? String(b.member_profile_id) : null
        await track('walkthrough.booked', { guest: !member }, member, {
          idempotencyKey: `walkthrough.booked:${bookingId}`,
          gaIdentity: await readGaIdentity().catch(() => null),
        })
      })
      .catch(() => false)

    const admin = createAdminClient()
    const member = b.member_profile_id ? await resolveOwner(admin, String(b.member_profile_id)) : null
    const email = member?.email ?? ((b.guest_email as string) || null)
    if (!email) return out
    const name = member && member.name !== 'there' ? member.name : ((b.guest_name as string) || null)

    const spaceId = await getRootSpaceId()
    if (!spaceId) return out
    // LIVE-2930: the walkthrough is booked, so Frequency's outreach drip to this person stops. The call may
    // live in another Space; the outreach runs on the root Space, keyed by the booker's address.
    await stopDripEnrollments({ spaceId, email, reason: 'booked' })
    const captured = await captureLead({
      spaceId,
      door: 'website_booking',
      email,
      displayName: name,
      label: 'Booked a creator call',
      channel: 'system',
      metadata: { source: 'creator_call', bookingId },
    })
    if (!captured) return out

    const holder = ((b.host_profile_id as string) || null) ?? (await callSpaceOwner())
    let deal = await openCreatorDeal(spaceId, captured.contactId)
    if (!deal) {
      const id = await createDealForCapturedLead({ spaceId, contactId: captured.contactId, displayName: name, email, source: 'creator_call', ownerId: holder })
      deal = id ? { id, stageId: null, ownerId: null } : null
    }
    if (!deal) return out
    out.dealId = deal.id
    await moveCreatorDeal(spaceId, deal, 'booked', holder)
    await upsertCallTodo(spaceId, deal.id, captured.contactId, holder, String(b.starts_at), creatorCallTodoTitle(name, email))
  } catch {
    /* best-effort: the booking already stands */
  }
  return out
}

async function upsertCallTodo(
  spaceId: string,
  dealId: string,
  contactId: string,
  holder: string | null,
  startsAt: string,
  title: string,
): Promise<void> {
  const { data: open } = await db()
    .from('crm_tasks')
    .select('id')
    .eq('space_id', spaceId)
    .eq('deal_id', dealId)
    .in('status', OPEN_TASK_STATUSES)
    .like('title', `${CREATOR_CALL_TODO_PREFIX}%`)
    .limit(1)
  const existing = open?.[0]?.id as string | undefined
  const row = { title, due_at: startsAt, assignee_profile_id: holder, contact_id: contactId, est_minutes: 15 }
  if (existing) {
    await db().from('crm_tasks').update({ ...row, updated_at: new Date().toISOString() }).eq('id', existing).eq('space_id', spaceId)
    return
  }
  await db().from('crm_tasks').insert([{ ...row, space_id: spaceId, deal_id: dealId, status: 'open', created_by: holder }])
}

/**
 * A claim opened (or reused) a creator deal (LIVE-2691). Leave one "Reach out" to-do on it for its
 * holder, due an hour after the claim, so the team email's "within the hour" is held by Today too.
 * A deal that already has an open reach-out to-do gets no second one. Never throws.
 */
export async function onCreatorDealClaimed(input: {
  spaceId: string
  dealId: string
  contactId: string
  name: string | null
  email: string
  eventTitle: string
  now?: Date
}): Promise<void> {
  // LIVE-2930: the person claimed their event, so any outreach drip to them in this Space stops.
  await stopDripEnrollments({ spaceId: input.spaceId, contactId: input.contactId, email: input.email, reason: 'claimed' })
  try {
    const { data: deal } = await db().from('crm_deals').select('owner_id').eq('id', input.dealId).eq('space_id', input.spaceId).maybeSingle()
    const holder = ((deal?.owner_id as string) || null) ?? (await callSpaceOwner())
    const { data: open } = await db()
      .from('crm_tasks')
      .select('id')
      .eq('space_id', input.spaceId)
      .eq('deal_id', input.dealId)
      .in('status', OPEN_TASK_STATUSES)
      .like('title', `${REACH_OUT_TODO_PREFIX}%`)
      .limit(1)
    if (open?.length) return
    await db().from('crm_tasks').insert([
      {
        space_id: input.spaceId,
        deal_id: input.dealId,
        contact_id: input.contactId,
        title: reachOutTodoTitle(input.name, input.email, input.eventTitle),
        due_at: reachOutDueAt(input.now ?? new Date()),
        assignee_profile_id: holder,
        status: 'open',
        est_minutes: 5,
        created_by: holder,
      },
    ])
  } catch {
    /* best-effort: the claim already stands */
  }
}

/**
 * The host pressed Held or No-show on the deal page (LIVE-2720). Held moves the deal forward to Call
 * held and leaves "Send {name} the Founding Year link" due now. No-show puts it back at Contacted and
 * leaves "Rebook {name}" for 9 AM Pacific tomorrow. Either way the open call to-do is closed, and the
 * new to-do goes to the deal's holder. The caller gates (Console staff). Returns false on any miss, and
 * 'moved' when the deal has left `fromStageId`, the stage on screen: nothing is written then.
 */
export async function recordCreatorCallOutcome(dealId: string, outcome: CreatorCallOutcome, by: string, now = new Date(), fromStageId?: string | null): Promise<boolean | 'moved'> {
  try {
    const spaceId = await getRootSpaceId()
    if (!spaceId) return false
    const { data: deal } = await db()
      .from('crm_deals')
      .select('id, stage_id, owner_id, contact_id, contact_name, title, status, updated_at')
      .eq('id', dealId)
      .eq('space_id', spaceId)
      .maybeSingle()
    if (deal && fromStageId && deal.stage_id !== fromStageId) return 'moved'
    if (!deal || deal.status !== 'open') return false
    const { data: stages } = await db().from('crm_stages').select('id, name, kind, sort_order').eq('space_id', spaceId)
    const list = (stages ?? []) as { id: string; name: string; kind: string; sort_order: number | null }[]
    const target = pickCreatorStage(list, outcome === 'held' ? 'held' : 'contacted')
    if (!target) return false
    const stamp = now.toISOString()
    let write = db().from('crm_deals').update({ stage_id: target.id, updated_at: stamp }).eq('id', dealId).eq('space_id', spaceId)
    if (fromStageId) write = write.eq('stage_id', fromStageId)
    const { data: moved, error } = await write.select('id')
    if (error) return false
    if (!moved?.length) return 'moved'
    // Only a successful stage transition is a call result. A rebooking has its own deal version.
    if (deal.stage_id !== target.id) {
      await import('@/lib/ops/creator-milestones')
        .then(({ recordCallResult }) => recordCallResult(dealId, String(deal.updated_at || stamp), outcome))
        .catch(() => console.warn('[creator call] outcome tracking unavailable'))
    }
    await db()
      .from('crm_tasks')
      .update({ status: 'done', completed_at: stamp, updated_at: stamp })
      .eq('space_id', spaceId)
      .eq('deal_id', dealId)
      .in('status', OPEN_TASK_STATUSES)
      .like('title', `${CREATOR_CALL_TODO_PREFIX}%`)
    const holder = ((deal.owner_id as string) || null) ?? by
    const name = String(deal.contact_name || deal.title || '')
    await db().from('crm_tasks').insert([
      {
        space_id: spaceId,
        deal_id: dealId,
        contact_id: (deal.contact_id as string) ?? null,
        title: outcomeTodoTitle(outcome, name),
        due_at: outcome === 'held' ? stamp : nextMorningPacific(now),
        assignee_profile_id: holder,
        status: 'open',
        est_minutes: 5,
        created_by: by,
      },
    ])
    // LIVE-2938: a no-show gets a same-day note from Daniel with the link to pick another time (switch-gated,
    // once per booking).
    if (outcome === 'no_show') {
      const { scheduleWalkthroughMissedForContact } = await import('@/lib/crm/walkthrough-followups')
      await scheduleWalkthroughMissedForContact((deal.contact_id as string) ?? null)
    }
    return true
  } catch {
    return false
  }
}

/**
 * Vera touched a creator (LIVE-2740). Her first note moves the contact's open deal forward to
 * Contacted and closes its "Reach out" to-do (the reach-out happened). A clear no closes the deal as
 * Lost. Keyed by the root-Space contact Vera writes to. Never throws.
 */
export async function creatorDealTouched(contactId: string, what: 'contacted' | 'lost'): Promise<void> {
  try {
    const spaceId = await getRootSpaceId()
    if (!spaceId || !contactId) return
    const deal = await openCreatorDeal(spaceId, contactId)
    if (!deal) return
    const stamp = new Date().toISOString()
    if (what === 'contacted') {
      await moveCreatorDeal(spaceId, deal, 'contacted')
      await db()
        .from('crm_tasks')
        .update({ status: 'done', completed_at: stamp, updated_at: stamp })
        .eq('space_id', spaceId)
        .eq('deal_id', deal.id)
        .in('status', OPEN_TASK_STATUSES)
        .like('title', `${REACH_OUT_TODO_PREFIX}%`)
      return
    }
    const { data: lost } = await db().from('crm_stages').select('id').eq('space_id', spaceId).eq('kind', 'lost').order('sort_order', { ascending: true }).limit(1)
    const stageId = (lost?.[0]?.id as string) ?? null
    await db()
      .from('crm_deals')
      .update({ ...(stageId ? { stage_id: stageId } : {}), status: 'lost', closed_at: stamp, updated_at: stamp })
      .eq('id', deal.id)
      .eq('space_id', spaceId)
  } catch {
    /* best-effort: Vera's note already went */
  }
}

/** The FlowWeb reply to-do (LIVE-2723). Its prefix is how a repeat FlowWeb post finds it. */
const FLOWWEB_REPLY_PREFIX = 'Reply to '

/**
 * A FlowWeb lead (LIVE-2723, owner ask 2026-12-01: FlowWeb is an endless lead source; LIVE-2842, owner card
 * 2026-12-02: every FlowWeb lead is a Deal at Lead as soon as it arrives, so Daniel can write from Deals).
 * Their root contact's open deal is reused, or one opens held by Daniel (source flowweb) at the first stage.
 * Once a FlowWeb note has gone it moves forward to Contacted. On a reply it also gets one "Reply to {name}"
 * to-do for the holder, due now, so the warmest moment sits in Today. A repeat FlowWeb post adds nothing. A
 * lead who said no closes an open deal as Lost and never opens one. Never throws.
 */
export async function onFlowwebLead(input: {
  contactId: string
  email: string
  name: string | null
  sent?: boolean
  replied: boolean
  declined: boolean
}): Promise<void> {
  try {
    if (input.declined) {
      await creatorDealTouched(input.contactId, 'lost')
      return
    }
    const spaceId = await getRootSpaceId()
    if (!spaceId) return
    let deal = await openCreatorDeal(spaceId, input.contactId)
    if (!deal) {
      const id = await createDealForCapturedLead({
        spaceId,
        contactId: input.contactId,
        displayName: input.name,
        email: input.email,
        source: 'flowweb',
        ownerId: await callSpaceOwner(),
      })
      deal = id ? { id, stageId: null, ownerId: null } : null
    }
    if (!deal) return
    if (!input.sent && !input.replied) return
    await moveCreatorDeal(spaceId, deal, 'contacted')
    if (!input.replied) return
    const { data: seen } = await db()
      .from('crm_tasks')
      .select('id')
      .eq('space_id', spaceId)
      .eq('deal_id', deal.id)
      .like('title', `${FLOWWEB_REPLY_PREFIX}%`)
      .limit(1)
    if (seen?.length) return
    const { data: row } = await db().from('crm_deals').select('owner_id').eq('id', deal.id).maybeSingle()
    const holder = ((row?.owner_id as string) || null) ?? (await callSpaceOwner())
    const who = (input.name ?? '').trim() || input.email
    await db().from('crm_tasks').insert([
      {
        space_id: spaceId,
        deal_id: deal.id,
        contact_id: input.contactId,
        title: `${FLOWWEB_REPLY_PREFIX}${who} (FlowWeb) and offer the walkthrough`.slice(0, 200),
        due_at: new Date().toISOString(),
        assignee_profile_id: holder,
        status: 'open',
        est_minutes: 5,
        created_by: holder,
      },
    ])
  } catch {
    /* best-effort: the FlowWeb sync already stands */
  }
}

const SPACE_LAUNCH_TODO_PREFIX = 'Say hi to '

/**
 * A member launched a Space on their own (LIVE-3344, 12-minute launch deep dive 2026-12-09). Until now a self-serve
 * launch never reached Frequency's own pipeline, so the warmest lead there is (someone who just built their business
 * page) was invisible in Deals. Their root contact's open deal is reused, or one opens held by Daniel (source
 * space_launch) at the first stage, named for the Space; either way the holder gets one "Say hi to {name}" to-do for the
 * next morning, Pacific. Nothing is sent to the member: the to-do is for a person to act on. A launch with no root
 * contact yet (the signup's contact write failed) adds nothing. Idempotent per deal. Never throws.
 */
export async function onSpaceLaunched(input: { profileId: string; spaceName: string; spaceSlug: string }): Promise<void> {
  try {
    const spaceId = await getRootSpaceId()
    if (!spaceId || !input.profileId) return
    const { data: contact } = await db()
      .from('contacts')
      .select('id, email, display_name')
      .eq('space_id', spaceId)
      .eq('profile_id', input.profileId)
      .limit(1)
      .maybeSingle()
    const contactId = (contact?.id as string) || null
    if (!contactId) return
    const who = ((contact?.display_name as string) ?? '').trim() || ((contact?.email as string) ?? '').trim() || 'a new owner'
    const space = input.spaceName.trim() || input.spaceSlug
    let deal = await openCreatorDeal(spaceId, contactId)
    if (!deal) {
      const id = await createDealForCapturedLead({
        spaceId,
        contactId,
        displayName: (contact?.display_name as string) ?? null,
        email: (contact?.email as string) ?? null,
        source: 'space_launch',
        ownerId: await callSpaceOwner(),
      })
      if (!id) return
      await db().from('crm_deals').update({ title: `${space} (launched by ${who})`.slice(0, 200) }).eq('id', id)
      deal = { id, stageId: null, ownerId: null }
    }
    const { data: seen } = await db()
      .from('crm_tasks')
      .select('id')
      .eq('space_id', spaceId)
      .eq('deal_id', deal.id)
      .like('title', `${SPACE_LAUNCH_TODO_PREFIX}%`)
      .limit(1)
    if (seen?.length) return
    const { data: row } = await db().from('crm_deals').select('owner_id').eq('id', deal.id).maybeSingle()
    const holder = ((row?.owner_id as string) || null) ?? (await callSpaceOwner())
    await db().from('crm_tasks').insert([
      {
        space_id: spaceId,
        deal_id: deal.id,
        contact_id: contactId,
        title: `${SPACE_LAUNCH_TODO_PREFIX}${who}, who just launched ${space} (/spaces/${input.spaceSlug})`.slice(0, 200),
        due_at: nextMorningPacific(new Date()),
        assignee_profile_id: holder,
        status: 'open',
        est_minutes: 5,
        created_by: holder,
      },
    ])
  } catch {
    /* best-effort: the Space stands */
  }
}
