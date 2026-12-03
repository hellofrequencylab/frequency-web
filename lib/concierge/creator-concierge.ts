import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { enqueue } from '@/lib/queue/outbox'
import { envFlag } from '@/lib/env/string'
import { getRootSpaceId } from '@/lib/crm/import/store'
import { canEmailContact } from '@/lib/crm/contact-consent'
import { resolveSendGate } from '@/lib/comms/send-gate'
import { startConversationMessage } from '@/lib/comms/conversation-compose'
import { conversationFrom } from '@/lib/comms/from-address'
import { isAutonomySwitchOn, isBreakerArmed } from '@/lib/ai/vera/autonomy-config'
import { completeText } from '@/lib/ai/complete'
import { aiAvailable } from '@/lib/ai/usage'
import { getSpaceById } from '@/lib/spaces/store'
import {
  afterBookingPlaced,
  getPublicSpaceBookingTimezone,
  listPublicOpenSlots,
  readCalendarBlocks,
  validateAndPlaceBooking,
} from '@/lib/spaces/booking'
import { CREATOR_CALL_BOOKING_SLUG, CREATOR_CALL_SERVICE_ID, CREATOR_CALL_URL } from '@/lib/events/creator-call'
import { leadRecipients } from '@/lib/crm/lead-notify'
import {
  bookedMessage,
  followUpMessage,
  handoffMessage,
  introMessage,
  newTimesMessage,
  type ConciergeMessage,
} from './creator-messages'
import { REPLY_SYSTEM, mentionsMoney, parseReplyMove, replyForModel } from './creator-reply'
import { creatorDealTouched } from '@/lib/crm/creator-deal'

// THE CREATOR CONCIERGE (LIVE-2670). After someone claims a found event, Vera runs the scheduling
// conversation by email: a first note with three open call times, replies read and answered (book the
// picked time, offer other times, stop), and three follow-ups. Anything else is handed to a person.
//
// Owner rulings 2026-12-01 (claim thread): scheduling sends on its own in this lane only; price,
// refund and unclear replies wait for a person; Vera checks both Daniel's and Frequency's calendars;
// mail comes from Frequency, signed "The Frequency team", with a disclosure line.
//
// THREE SWITCHES, ALL REQUIRED, ALL CHECKED BEFORE EVERY SEND:
//   1. CREATOR_CONCIERGE_ENABLED (env, envFlag): this lane's own switch.
//   2. vera_autonomy_enabled (platform flag): the global Vera stop. This lane reads the switch as set,
//      not the February date the other categories wait for, by the owner's ruling for this lane only.
//   3. vera_breaker_armed: a tripped breaker stops this lane too.
// With any switch off nothing is sent: the team gets a bell with what Vera would have done.
//
// AN OPERATOR CAN STEP IN AT ANY TIME. Every message lands on one email thread in the console's
// conversations. The moment a person on the team writes in that thread, Vera stops for good on it.
// Pausing a creator (contacts.meta.concierge.status = 'paused') stops her too.
//
// State lives on the contact (contacts.meta.concierge), so this needs no migration.

export const CONCIERGE_JOB_KIND = 'creator_concierge'

const DAY_MS = 24 * 60 * 60 * 1000
/** Most Vera messages one creator gets in 24 hours, and the lane in a day. */
const PER_THREAD_DAY_CAP = 4
const LANE_DAY_CAP = 60
/** The deadline note goes out Dec 30, 10 AM Pacific. */
const DEADLINE_NOTE_AT = '2026-12-30T18:00:00Z'
const OFFERED = 3

type Step = 'intro' | 'day2' | 'day5' | 'deadline' | 'reply'
type Status = 'active' | 'paused' | 'handed_off' | 'booked' | 'stopped'

interface ConciergeState {
  status: Status
  profileId: string
  email: string
  firstName: string | null
  eventTitle: string
  startedAt: string
  conversationId?: string
  /** ISO instants offered in the last message, in order. */
  offered?: string[]
  /** The newest inbound message already read, so a redelivered nudge never reads it twice. */
  readThrough?: string
  sent?: string[]
  note?: string
}

type Loose = {
  from: (t: string) => {
    select: (c: string) => Record<string, (...a: unknown[]) => unknown>
    update: (row: Record<string, unknown>) => { eq: (k: string, v: string) => Promise<{ error: unknown }> }
    insert: (row: Record<string, unknown>) => Promise<{ error: unknown }>
  }
}
const db = () => createAdminClient() as unknown as Loose

async function readContact(contactId: string): Promise<{ meta: Record<string, unknown>; state: ConciergeState | null }> {
  const q = db().from('contacts').select('meta') as unknown as {
    eq: (k: string, v: string) => { maybeSingle: () => Promise<{ data: { meta: Record<string, unknown> | null } | null }> }
  }
  const { data } = await q.eq('id', contactId).maybeSingle()
  const meta = (data?.meta ?? {}) as Record<string, unknown>
  const state = meta.concierge && typeof meta.concierge === 'object' ? (meta.concierge as ConciergeState) : null
  return { meta, state }
}

async function writeState(contactId: string, meta: Record<string, unknown>, state: ConciergeState): Promise<void> {
  await db().from('contacts').update({ meta: { ...meta, concierge: state }, updated_at: new Date().toISOString() }).eq('id', contactId)
}

/** Start the concierge for a freshly claimed event. A creator already in it (a second claim) is left
 *  alone. Best-effort: never throws, never fails the claim. */
export async function startCreatorConcierge(input: {
  contactId: string
  profileId: string
  email: string
  name: string | null
  eventTitle: string
}): Promise<void> {
  // Lane switch off: queue nothing and write nothing, so a later switch-on never finds half-started
  // creators who would get follow-ups with no first note. The claim notice still tells the team.
  if (!laneOn()) return
  try {
    const { meta, state } = await readContact(input.contactId)
    if (state) return
    const now = new Date()
    await writeState(input.contactId, meta, {
      status: 'active',
      profileId: input.profileId,
      email: input.email,
      firstName: (input.name ?? '').trim().split(/\s+/)[0] || null,
      eventTitle: input.eventTitle,
      startedAt: now.toISOString(),
      sent: [],
    })
    const plan: { step: Step; at: Date }[] = [
      { step: 'intro', at: now },
      { step: 'day2', at: new Date(now.getTime() + 2 * DAY_MS) },
      { step: 'day5', at: new Date(now.getTime() + 5 * DAY_MS) },
    ]
    const deadline = new Date(DEADLINE_NOTE_AT)
    if (deadline.getTime() - now.getTime() > DAY_MS) plan.push({ step: 'deadline', at: deadline })
    for (const p of plan) {
      await enqueue(
        CONCIERGE_JOB_KIND,
        { contactId: input.contactId, step: p.step },
        { runAfter: p.at, dedupeKey: `creator_concierge:${input.contactId}:${p.step}` },
      )
    }
  } catch {
    /* best-effort */
  }
}

/** A creator replied in a concierge thread: read it now. Called by the inbound webhook. Never throws. */
export async function nudgeConciergeOnReply(conversationId: string): Promise<void> {
  try {
    const q = db().from('comms_conversations').select('contact_id, metadata') as unknown as {
      eq: (k: string, v: string) => {
        maybeSingle: () => Promise<{ data: { contact_id: string | null; metadata: Record<string, unknown> | null } | null }>
      }
    }
    const { data } = await q.eq('id', conversationId).maybeSingle()
    if (!data?.contact_id || data.metadata?.source !== 'creator_concierge') return
    await enqueue(CONCIERGE_JOB_KIND, { contactId: data.contact_id, step: 'reply' }, { runAfter: new Date() })
  } catch {
    /* best-effort: the reply is already on the thread for a person to read */
  }
}

interface ThreadMessage {
  direction: string
  author_kind: string
  body: string
  created_at: string
  is_internal: boolean
}

async function threadMessages(conversationId: string): Promise<ThreadMessage[]> {
  const q = db().from('comms_messages').select('direction, author_kind, body, created_at, is_internal') as unknown as {
    eq: (k: string, v: string) => { order: (k: string, o: { ascending: boolean }) => { limit: (n: number) => Promise<{ data: ThreadMessage[] | null }> } }
  }
  const { data } = await q.eq('conversation_id', conversationId).order('created_at', { ascending: true }).limit(200)
  return (data ?? []).filter((m) => !m.is_internal)
}

/** A person on the team wrote in the thread: Vera steps back for good. PURE. */
export function humanTookOver(messages: { direction: string; author_kind: string }[]): boolean {
  return messages.some((m) => m.direction === 'outbound' && (m.author_kind === 'staff' || m.author_kind === 'leader'))
}

/** This lane's own switch. Off, the concierge does nothing at all: no jobs, no state, no bells. */
function laneOn(): boolean {
  return envFlag('CREATOR_CONCIERGE_ENABLED')
}

async function switchesOn(): Promise<boolean> {
  if (!laneOn()) return false
  try {
    const [on, armed] = await Promise.all([isAutonomySwitchOn(), isBreakerArmed()])
    return on && armed
  } catch {
    return false
  }
}

/** Every Vera-authored message in the last day. Vera's other lanes wait for February, so today this
 *  is the concierge's own count; once they open it is a stricter shared ceiling, which is the safe side. */
async function laneSentToday(): Promise<number> {
  const q = db().from('comms_messages').select('id') as unknown as {
    eq: (k: string, v: string) => { gte: (k: string, v: string) => { limit: (n: number) => Promise<{ data: unknown[] | null }> } }
  }
  const { data } = await q
    .eq('author_kind', 'vera')
    .gte('created_at', new Date(Date.now() - DAY_MS).toISOString())
    .limit(LANE_DAY_CAP + 1)
  return (data ?? []).length
}

/** A bell for the team (Frequency's own Space has no owner, so its active admins). Never throws. */
async function bellTeam(contactId: string, body: string): Promise<void> {
  try {
    const spaceId = await getRootSpaceId()
    if (!spaceId) return
    const recipients = await leadRecipients(createAdminClient(), spaceId, null)
    for (const p of recipients) {
      try {
        await db()
          .from('notifications')
          .insert({ recipient_id: p, type: 'crm_concierge', reference_type: 'contact', reference_id: contactId, body: body.slice(0, 280) })
      } catch {
        /* best-effort */
      }
    }
  } catch {
    /* best-effort: the thread itself is still in the console */
  }
}

/** Open times for the creator call that are free on BOTH calendars: Daniel's (the Daniel Tyack Space,
 *  whose own booking reader already drops its busy time) and Frequency's (the root Space's busy time). */
async function openTimes(callSpaceId: string, rootSpaceId: string | null, skip: string[] = []): Promise<string[]> {
  const [slots, rootBlocks] = await Promise.all([
    listPublicOpenSlots(callSpaceId, CREATOR_CALL_SERVICE_ID),
    rootSpaceId ? readCalendarBlocks(rootSpaceId, new Date().toISOString()) : Promise.resolve([]),
  ])
  const soonest = Date.now() + 3 * 60 * 60 * 1000
  const picked: string[] = []
  const days = new Set<string>()
  for (const s of slots) {
    const start = new Date(s.startsAt).getTime()
    const end = start + s.slotMinutes * 60 * 1000
    if (start < soonest || skip.includes(s.startsAt)) continue
    if (rootBlocks.some((b) => b.startMs < end && b.endMs > start)) continue
    const day = s.startsAt.slice(0, 10)
    if (days.has(day)) continue // spread the offer across days
    days.add(day)
    picked.push(s.startsAt)
    if (picked.length === OFFERED) break
  }
  return picked
}

/** Send one concierge message on the creator's thread, through every gate. Returns whether it went. */
async function send(contactId: string, state: ConciergeState, msg: ConciergeMessage, what: string): Promise<boolean> {
  const owner = process.env.CRM_INBOX_OWNER_PROFILE_ID ?? null
  const held = async (why: string) => {
    // A held follow-up needs no person: the first note's bell already asked for one.
    if (what === 'day2' || what === 'day5' || what === 'deadline') return false
    // One bell per held kind of note, not one per retry.
    if (state.note === `held:${what}`) return false
    state.note = `held:${what}`
    await bellTeam(contactId, `Vera held a note to ${state.firstName ?? state.email} (${what}): ${why}. Open the contact to reply yourself.`)
    return false
  }
  if (!owner) return held('no inbox owner is set')
  if (!(await switchesOn())) return held('the concierge switches are off')
  if ((await laneSentToday()) >= LANE_DAY_CAP) return held('the daily limit is reached')
  if (state.conversationId) {
    const recent = (await threadMessages(state.conversationId)).filter(
      (m) => m.author_kind === 'vera' && Date.now() - new Date(m.created_at).getTime() < DAY_MS,
    )
    if (recent.length >= PER_THREAD_DAY_CAP) return held('this creator already had enough notes today')
  }
  const consent = await canEmailContact(state.email, 'transactional')
  if (!consent.allowed) return held('they unsubscribed')
  const gate = await resolveSendGate(state.profileId, 'email', 'lifecycle', { email: state.email })
  if (!gate.allowed) return held('their email settings block it')

  const started = await startConversationMessage({
    ownerProfileId: owner,
    actorProfileId: owner,
    actorAuthorKind: 'vera',
    from: conversationFrom('Frequency'),
    signature: null,
    email: state.email,
    contactId,
    profileId: state.profileId,
    spaceId: null,
    subject: msg.subject,
    body: msg.body,
    metadata: { source: 'creator_concierge' },
  })
  if (!started) return held('the send failed')
  state.conversationId = started.conversationId
  state.sent = [...(state.sent ?? []), what]
  return true
}

/** The queue handler: run one concierge step for one creator. Idempotent by state. */
export async function runCreatorConciergeStep(payload: Record<string, unknown>): Promise<void> {
  const contactId = typeof payload.contactId === 'string' ? payload.contactId : ''
  const step = payload.step as Step
  if (!contactId || !['intro', 'day2', 'day5', 'deadline', 'reply'].includes(step)) return
  if (!laneOn()) return

  const { meta, state } = await readContact(contactId)
  if (!state || state.status !== 'active') return

  const messages = state.conversationId ? await threadMessages(state.conversationId) : []
  if (humanTookOver(messages)) {
    await writeState(contactId, meta, { ...state, status: 'paused', note: 'A person on the team replied, so Vera stepped back.' })
    return
  }

  const callSpace = await (async () => {
    const q = db().from('spaces').select('id') as unknown as {
      eq: (k: string, v: string) => { maybeSingle: () => Promise<{ data: { id: string } | null }> }
    }
    const { data } = await q.eq('slug', CREATOR_CALL_BOOKING_SLUG).maybeSingle()
    return data?.id ? await getSpaceById(data.id) : null
  })()
  if (!callSpace) return
  const rootSpaceId = await getRootSpaceId()
  const tz = await getPublicSpaceBookingTimezone(callSpace.id)
  const who = { firstName: state.firstName, eventTitle: state.eventTitle }

  if (await hasUpcomingCall(callSpace.id, state.profileId)) {
    await writeState(contactId, meta, { ...state, status: 'booked' })
    return
  }

  if (step === 'reply') {
    const inbound = messages.filter((m) => m.direction === 'inbound' && (!state.readThrough || m.created_at > state.readThrough))
    const latest = inbound[inbound.length - 1]
    if (!latest) return
    state.readThrough = latest.created_at
    const words = replyForModel(inbound.map((m) => m.body).join('\n\n'))
    const move = mentionsMoney(words) ? ({ move: 'handoff' } as const) : await readMove(words, state)

    if (move.move === 'pick') {
      const at = (state.offered ?? [])[move.pick - 1]
      const placed = at
        ? await validateAndPlaceBooking({
            space: { id: callSpace.id, slug: callSpace.slug },
            booker: { profileId: state.profileId },
            startsAtISO: at,
            note: `Creator call (claimed ${state.eventTitle})`,
            serviceTypeId: CREATOR_CALL_SERVICE_ID,
            answers: null,
            rescheduledFrom: null,
          })
        : null
      if (placed && placed.ok) {
        await afterBookingPlaced(callSpace, placed).catch(() => {})
        await send(contactId, state, bookedMessage(who, at, tz), 'booked')
        await writeState(contactId, meta, { ...state, status: 'booked' })
        await bellTeam(contactId, `Vera booked ${state.firstName ?? state.email} for a creator call.`)
        return
      }
      // The time went, or was never offered: offer fresh ones.
      const fresh = await openTimes(callSpace.id, rootSpaceId, at ? [at] : [])
      if (await send(contactId, state, newTimesMessage(who, fresh.map((s) => ({ startsAt: s })), tz, CREATOR_CALL_URL), 'new_times')) state.offered = fresh
      await writeState(contactId, meta, state)
      return
    }
    if (move.move === 'other_time') {
      const fresh = await openTimes(callSpace.id, rootSpaceId, state.offered ?? [])
      if (await send(contactId, state, newTimesMessage(who, fresh.map((s) => ({ startsAt: s })), tz, CREATOR_CALL_URL), 'new_times')) state.offered = fresh
      await writeState(contactId, meta, state)
      return
    }
    if (move.move === 'stop') {
      await writeState(contactId, meta, { ...state, status: 'stopped', note: 'They said no thanks.' })
      // A clear no closes the deal as Lost (LIVE-2740).
      await creatorDealTouched(contactId, 'lost')
      await bellTeam(contactId, `${state.firstName ?? state.email} said no thanks to a call. Vera stopped.`)
      return
    }
    await send(contactId, state, handoffMessage(who), 'handoff')
    await writeState(contactId, meta, { ...state, status: 'handed_off', note: 'Waiting on a person.' })
    await bellTeam(contactId, `${state.firstName ?? state.email} asked something Vera leaves to a person. Please reply in their thread.`)
    return
  }

  // A scheduled note. Skip it if they wrote back and it is still unread by a person.
  if (step !== 'intro' && messages.some((m) => m.direction === 'inbound')) return
  if ((state.sent ?? []).includes(step)) return
  // A follow-up never goes before the first note: if the intro was held, this step sends it instead.
  const note: Exclude<Step, 'reply'> = (state.sent ?? []).includes('intro') ? step : 'intro'
  if (note !== step && (state.sent ?? []).length > 0) return
  const offered = await openTimes(callSpace.id, rootSpaceId)
  const slots = offered.map((s) => ({ startsAt: s }))
  const msg = note === 'intro' ? introMessage(who, slots, tz, CREATOR_CALL_URL) : followUpMessage(note, who, slots, tz, CREATOR_CALL_URL)
  if (await send(contactId, state, msg, note)) {
    state.offered = offered
    // Vera's first note is the first touch: the deal moves to Contacted (LIVE-2740).
    if (note === 'intro') await creatorDealTouched(contactId, 'contacted')
  }
  await writeState(contactId, meta, state)
}

async function readMove(words: string, state: ConciergeState) {
  if (!words || !(await aiAvailable())) return { move: 'handoff' } as const
  try {
    const res = await completeText({
      accounting: { feature: 'creator-concierge', profileId: state.profileId },
      system: REPLY_SYSTEM,
      messages: [{ role: 'user', content: `Offered times: ${(state.offered ?? []).length}\n\nReply:\n${words}` }],
      tier: 'haiku',
      maxTokens: 40,
    })
    return parseReplyMove(res.text, (state.offered ?? []).length)
  } catch {
    return { move: 'handoff' } as const
  }
}

async function hasUpcomingCall(spaceId: string, profileId: string): Promise<boolean> {
  const q = db().from('space_bookings').select('id') as unknown as {
    eq: (k: string, v: string) => {
      eq: (k: string, v: string) => {
        eq: (k: string, v: string) => { in: (k: string, v: string[]) => { gte: (k: string, v: string) => { limit: (n: number) => Promise<{ data: unknown[] | null }> } } }
      }
    }
  }
  const { data } = await q
    .eq('space_id', spaceId)
    .eq('member_profile_id', profileId)
    .eq('service_type_id', CREATOR_CALL_SERVICE_ID)
    .in('status', ['confirmed', 'pending'])
    .gte('starts_at', new Date().toISOString())
    .limit(1)
  return (data ?? []).length > 0
}
