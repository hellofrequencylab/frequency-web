'use server'

import { revalidatePath } from 'next/cache'
import { rsvpRecipient } from '@/lib/events/host-rsvp-notice'
import { notifyEventPeople } from '@/lib/notifications/event-notice'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { promoteFromWaitlist } from '@/lib/events/capacity'
import { notifyPromotedSeat } from '@/lib/events/waitlist-notify'
import { leaveSeat } from '@/lib/events/leave-seat'
import { getMyProfileId } from '@/lib/auth'
import { type ActionResult, ok, fail, safeErrorMessage } from '@/lib/action-result'
import { isEventCohost } from '@/lib/events/cohosts'
import { viewerActsAsEventHost } from '@/lib/events/host-gate'
import { loadEventCrmAccess, eventCrmLockedError } from '@/lib/events/crm-access'
import {
  setRsvp,
  approveRsvp,
  eventRequiresApproval,
  type RsvpStatus,
  type ApprovalStatus,
} from '@/lib/events/rsvp-depth'
import { composeEventDispatch, type ComposeEventDispatchResult } from '@/lib/events/dispatch'
import { sendRsvpApprovedNotice } from '@/lib/events/guest-rsvp-email'
import { findOrCreateDirectConversation } from '@/lib/messages/direct-conversation'
import { isBlockedBetween } from '@/lib/blocking'
import { rateLimitOk } from '@/lib/rate-limit'
import { RASTER_IMAGE_MESSAGE, verifyRasterUpload } from '@/lib/storage/raster-image'
import { eventOpenForRsvp, hostRsvpLine, MAX_PLUS_ONES } from '@/lib/events/rsvp-gate'
import { canAnswerCircleEvent } from '@/lib/circles/removal'
import { notifyDirectMessage } from '@/lib/messages/dm-notify'

// Post-event social loop (slice B-2): the event activity feed (event_posts), the
// recap album (event_media), and cohosts (event_cohosts).
//
// The admin client bypasses RLS, so every action re-checks authorization here
// server-side (same posture as app/(main)/feed/actions.ts). event_posts,
// event_media, and event_cohosts are in lib/database.types.ts now, so the admin
// client is used directly and these reads/writes are fully typed.

const MAX_BODY = 2000
const MAX_CAPTION = 280
const MAX_IMAGE_BYTES = 10 * 1024 * 1024 // 10 MB

// Is this profile the host or a guest (any RSVP intent) of the event? Gates who
// may post a comment or add a recap photo. Cohosts count as guests too.
async function isOnEvent(
  admin: ReturnType<typeof createAdminClient>,
  eventId: string,
  profileId: string,
): Promise<boolean> {
  const { data: ev } = await admin
    .from('events')
    .select('host_id')
    .eq('id', eventId)
    .maybeSingle()
  if (!ev) return false
  if (ev.host_id === profileId) return true

  if (await isEventCohost(eventId, profileId)) return true

  const { data: rsvp } = await admin
    .from('event_rsvps')
    .select('status')
    .eq('event_id', eventId)
    .eq('profile_id', profileId)
    .maybeSingle()
  if (!rsvp || !['going', 'maybe', 'waitlist'].includes(rsvp.status ?? '')) return false
  // An answer to a members-only Circle gathering counts only while they are still in the Circle.
  return canAnswerCircleEvent(admin, eventId, profileId)
}

// True when the caller holds the event HOST's authority: the host themself, or platform
// staff (web_role admin/janitor). One shared seam (lib/events/host-gate, ADR-841) so every
// host-only action below — cohost management, transfer, moderation, dispatch — admits an
// operator too. Before this, a seeded listing with host_id = the staff poster (or NULL)
// locked even a platform admin out of its own settings rail.
async function isEventHost(eventId: string, profileId: string): Promise<boolean> {
  return viewerActsAsEventHost(eventId, profileId)
}

function revalidateEvent(slug: string) {
  revalidatePath(`/events/${slug}`)
}

// ── Message the host ──────────────────────────────────────────────────────────
// Powers the event Host profile box (the `event-lineup` module, repurposed): a guest writes the
// host a direct message from the event page. Reuses the shared 1:1 conversation seam
// (findOrCreateDirectConversation) + the messages table — the SAME messaging backend as /messages —
// so the note lands in a real conversation the host reads there. Deliberately does NOT gate on
// friendship (a visitor should be able to reach the host of an event they're eyeing), matching the
// marketplace service-enquiry entry point; the block gate + a rate limit stand in for that.
const MAX_HOST_MESSAGE = 2000

export async function messageHost(
  eventId: string,
  body: string,
): Promise<ActionResult<{ conversationId: string }>> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to message the host.')

  const trimmed = (body ?? '').trim().slice(0, MAX_HOST_MESSAGE)
  if (!trimmed) return fail('Write a message first.')

  const admin = createAdminClient()
  const { data: ev } = await admin
    .from('events')
    .select('host_id')
    .eq('id', eventId)
    .maybeSingle()
  const hostId = ev?.host_id ?? null
  if (!hostId) return fail('This event has no host to reach right now.')
  if (hostId === profileId) return fail('You are hosting this event.')

  // Block gate (parity with startConversation / sendMessage).
  if (await isBlockedBetween(profileId, hostId)) {
    return fail('You cannot message this host.')
  }

  // Spam guard: this bypasses the friendship gate, so cap notes per sender.
  if (!(await rateLimitOk('event_message_host', profileId, 5, '1 h'))) {
    return fail('You have sent a lot of messages. Try again in a little while.')
  }

  const conversationId = await findOrCreateDirectConversation(admin, profileId, hostId)
  const { error } = await admin.from('messages').insert({
    conversation_id: conversationId,
    sender_id: profileId,
    body: trimmed,
  })
  if (error) return fail('Could not send your message. Try again.')
  await notifyDirectMessage(admin, { conversationId, senderId: profileId, recipientId: hostId, body: trimmed })

  revalidatePath('/messages')
  revalidatePath(`/messages/${conversationId}`)
  return ok({ conversationId })
}

// ── Activity feed ─────────────────────────────────────────────────────────────

// The two image sources the composer offers, enforced SERVER-side too (an action is a POST
// endpoint, so the composer's own checks don't bind a direct invocation): an upload into OUR
// event-media bucket, or a direct https GIF/WebP link (the lightweight picker's contract,
// same regex shape as applyGif). Anything else is refused — previously any string landed in
// image_url and was rendered `unoptimized` (bypassing the next/image host allowlist) to every
// viewer of the event page. Returns the parser's serialisation, never the caller's string.
function safeEventPostImage(raw: string | null): { ok: true; url: string | null } | { ok: false } {
  if (!raw) return { ok: true, url: null }
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return { ok: false }
  }
  if (u.protocol !== 'https:') return { ok: false }
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (supabaseUrl && u.toString().startsWith(`${supabaseUrl}/storage/v1/object/public/event-media/`)) {
    return { ok: true, url: u.toString() }
  }
  if (/\.(gif|webp)$/i.test(u.pathname)) return { ok: true, url: u.toString() }
  return { ok: false }
}

export async function createEventPost(
  eventId: string,
  slug: string,
  body: string,
  imageUrl: string | null,
): Promise<ActionResult<void>> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to comment.')

  const trimmed = (body ?? '').trim().slice(0, MAX_BODY)
  const imageCheck = safeEventPostImage(imageUrl?.trim() || null)
  if (!imageCheck.ok) return fail('That image link is not supported. Upload a photo or paste a direct GIF link.')
  const image = imageCheck.url
  if (!trimmed && !image) return fail('Add a message or a photo first.')

  // Flood guard: the wall is open to any signed-in member (see below), and unlike
  // messageHost (5/h) it had no limiter at all. Generous enough for a lively thread.
  if (!(await rateLimitOk('event_post', profileId, 30, '1 h'))) {
    return fail('You are posting fast. Give it a few minutes.')
  }

  const admin = createAdminClient()
  // ANY signed-in member may comment on an event they can see (the RSVP/guest
  // requirement was dropped so the wall reads as open conversation — recap photos
  // below still require being on the event). The event just has to exist.
  const { data: ev } = await admin.from('events').select('id').eq('id', eventId).maybeSingle()
  if (!ev) return fail('This event no longer exists.')

  const { error } = await admin
    .from('event_posts')
    .insert({
      event_id: eventId,
      profile_id: profileId,
      body: trimmed,
      image_url: image,
    })
  if (error) {
    console.error('[createEventPost]', error.message)
    return fail('Could not post your comment. Please try again.')
  }

  revalidateEvent(slug)
  return ok()
}

export async function deleteEventPost(postId: string, slug: string) {
  const profileId = await getMyProfileId()
  if (!profileId) return

  const admin = createAdminClient()

  const { data: post } = await admin
    .from('event_posts')
    .select('id, event_id, profile_id')
    .eq('id', postId)
    .maybeSingle()
  if (!post) return

  // The author may remove their own comment; the event host moderates their page.
  const canDelete =
    post.profile_id === profileId || (await isEventHost(post.event_id, profileId))
  if (!canDelete) return

  await admin.from('event_posts').delete().eq('id', postId)
  revalidateEvent(slug)
}

// ── Recap album ───────────────────────────────────────────────────────────────

export async function uploadEventMedia(
  eventId: string,
  slug: string,
  formData: FormData,
): Promise<ActionResult<void>> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to add a photo.')

  const file = formData.get('image')
  const caption = formData.get('caption')
  if (!(file instanceof File) || file.size === 0) return fail('Pick a photo first.')
  if (file.size > MAX_IMAGE_BYTES) return fail('Keep the photo under 10 MB.')
  const cap = (typeof caption === 'string' ? caption.trim() : '').slice(0, MAX_CAPTION) || null

  const admin = createAdminClient()
  if (!(await isOnEvent(admin, eventId, profileId))) return fail('Only the host and guests can add photos.')

  // Upload server-side with the service-role client. The browser upload failed RLS
  // because the event-media INSERT policy requires the object path to be prefixed with
  // the caller's auth uid, and the SSR browser client did not carry that session — so it
  // went out as `anon` and was denied. The admin client side-steps the trap; isOnEvent
  // above is the real authorization gate (host or guest only).
  // Raster only, type read from the bytes, extension from that type, never the visitor's file name (SCAN-1217).
  const verified = await verifyRasterUpload(file)
  if (!verified) return fail(RASTER_IMAGE_MESSAGE)
  const path = `${profileId}/${eventId}/${Date.now()}-${Math.round(Math.random() * 1e6).toString(36)}.${verified.ext}`
  const { error: upErr } = await admin.storage
    .from('event-media')
    .upload(path, verified.bytes, { contentType: verified.type, upsert: false })
  if (upErr) {
    console.error('[uploadEventMedia upload]', upErr.message)
    return fail('Could not upload your photo. Please try again.')
  }
  const {
    data: { publicUrl },
  } = admin.storage.from('event-media').getPublicUrl(path)

  const { error } = await admin
    .from('event_media')
    .insert({
      event_id: eventId,
      profile_id: profileId,
      image_url: publicUrl,
      caption: cap,
    })
  if (error) {
    console.error('[uploadEventMedia]', error.message)
    return fail('Could not add your photo. Please try again.')
  }

  revalidateEvent(slug)
  return ok()
}

export async function deleteEventMedia(mediaId: string, slug: string) {
  const profileId = await getMyProfileId()
  if (!profileId) return

  const admin = createAdminClient()

  const { data: media } = await admin
    .from('event_media')
    .select('id, event_id, profile_id')
    .eq('id', mediaId)
    .maybeSingle()
  if (!media) return

  const canDelete =
    media.profile_id === profileId || (await isEventHost(media.event_id, profileId))
  if (!canDelete) return

  await admin.from('event_media').delete().eq('id', mediaId)
  revalidateEvent(slug)
}

// ── Cohosts (invite / accept lifecycle) ────────────────────────────────────────
// The host INVITES a member to cohost (status 'invited'); the invitee accepts or
// declines. Only an ACCEPTED cohost is displayed publicly and counts for the
// host-capability checks. `removeCohost` deletes the row either way (a host
// cancelling a pending invite, or removing a real cohost).

export async function inviteCohost(
  eventId: string,
  slug: string,
  handle: string,
): Promise<ActionResult<void>> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to manage cohosts.')

  const cleaned = handle.trim().replace(/^@/, '').toLowerCase()
  if (!cleaned) return fail('Enter a name or @handle.')

  const admin = createAdminClient()
  if (!(await isEventHost(eventId, profileId))) {
    return fail('Only the host can invite cohosts.')
  }

  // Resolve the handle to a real profile. A cohost must exist and not be the host.
  const { data: target } = await admin
    .from('profiles')
    .select('id')
    .eq('handle', cleaned)
    .maybeSingle()
  if (!target) return fail('We could not find that member.')
  if (target.id === profileId) return fail('You are already the host.')

  // A profile is a cohost of an event at most once (unique event_id, profile_id).
  // Look up any existing row so a re-invite after a decline works, and an already-
  // accepted cohost is a no-op the host reads as success.
  const { data: existing } = await admin
    .from('event_cohosts')
    .select('id, status')
    .eq('event_id', eventId)
    .eq('profile_id', target.id)
    .maybeSingle()

  const nowIso = new Date().toISOString()

  if (existing?.status === 'accepted') {
    // Already a live cohost — nothing to send.
    revalidateEvent(slug)
    return ok()
  }

  if (existing) {
    // A prior 'invited' (re-send) or 'declined' (re-invite) row: reset it to a
    // fresh pending invite rather than tripping the unique constraint.
    const { error: upErr } = await admin
      .from('event_cohosts')
      .update({ status: 'invited', invited_at: nowIso, responded_at: null, added_by: profileId })
      .eq('id', existing.id)
    if (upErr) {
      console.error('[inviteCohost update]', upErr.message)
      return fail('We could not send that invite. Please try again.')
    }
  } else {
    const { error } = await admin
      .from('event_cohosts')
      .insert({
        event_id: eventId,
        profile_id: target.id,
        added_by: profileId,
        status: 'invited',
        invited_at: nowIso,
      })
    if (error) {
      console.error('[inviteCohost insert]', error.message)
      return fail('We could not send that invite. Please try again.')
    }
  }

  // Tell the invitee. Best-effort: a notification failure never blocks the invite.
  // The bell prefixes the actor's (host's) name, so `body` is the predicate.
  try {
    const { data: ev } = await admin.from('events').select('title').eq('id', eventId).maybeSingle()
    const title = ev?.title ?? 'an event'
    await notifyEventPeople([target.id], profileId, 'cohost_invite', eventId, `invited you to cohost "${title}"`)
  } catch {
    /* best-effort */
  }

  revalidateEvent(slug)
  return ok()
}

// The invitee accepts their own pending invite: they become a real cohost and the
// host is notified. Invitee-only — the row's profile_id must equal the caller.
export async function acceptCohostInvite(
  eventId: string,
  slug: string,
): Promise<ActionResult<void>> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to respond to this invite.')

  const admin = createAdminClient()
  const { data: row } = await admin
    .from('event_cohosts')
    .select('id, status')
    .eq('event_id', eventId)
    .eq('profile_id', profileId)
    .maybeSingle()
  if (!row || row.status === 'declined') return fail('This invite is no longer open.')
  if (row.status === 'accepted') {
    // Already accepted — idempotent success.
    revalidateEvent(slug)
    return ok()
  }

  const { error } = await admin
    .from('event_cohosts')
    .update({ status: 'accepted', responded_at: new Date().toISOString() })
    .eq('id', row.id)
  if (error) {
    console.error('[acceptCohostInvite]', error.message)
    return fail('Could not accept the invite. Please try again.')
  }

  // Notify the host that their invite was accepted. Best-effort.
  try {
    const { data: ev } = await admin
      .from('events')
      .select('host_id, title')
      .eq('id', eventId)
      .maybeSingle()
    if (ev?.host_id) {
      await notifyEventPeople([ev.host_id], profileId, 'cohost_accepted', eventId, `accepted your invite to cohost "${ev.title}"`)
    }
  } catch {
    /* best-effort */
  }

  revalidateEvent(slug)
  return ok()
}

// The invitee declines their own pending invite: the row is marked 'declined' and
// stays out of every list. Invitee-only. Declining an already-accepted seat is not
// allowed here (that is a host removal via removeCohost).
export async function declineCohostInvite(
  eventId: string,
  slug: string,
): Promise<ActionResult<void>> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to respond to this invite.')

  const admin = createAdminClient()
  const { data: row } = await admin
    .from('event_cohosts')
    .select('id, status')
    .eq('event_id', eventId)
    .eq('profile_id', profileId)
    .maybeSingle()
  if (!row) return ok() // Nothing pending — nothing to decline.
  if (row.status === 'accepted') return fail('You are already a cohost of this event.')

  const { error } = await admin
    .from('event_cohosts')
    .update({ status: 'declined', responded_at: new Date().toISOString() })
    .eq('id', row.id)
  if (error) {
    console.error('[declineCohostInvite]', error.message)
    return fail('Could not decline the invite. Please try again.')
  }

  revalidateEvent(slug)
  return ok()
}

/** One row of the editor rail's cohost list (relation A, ADR-834): who the host has added or
 *  invited, so they can also REMOVE them from the same place they add them. */
export interface EditorCohostRow {
  profileId: string
  handle: string | null
  displayName: string
  avatarUrl: string | null
  status: 'invited' | 'accepted'
}

/** The current cohosts + pending invites for the editor rail (declined rows stay hidden; a
 *  re-invite resurrects them through inviteCohost). Host-gated like every cohost write; anyone
 *  else gets an empty list, and removeCohost re-checks the gate on the actual delete. */
export async function listEventCohostsForEditor(eventId: string): Promise<EditorCohostRow[]> {
  const profileId = await getMyProfileId()
  if (!profileId) return []

  const admin = createAdminClient()
  if (!(await isEventHost(eventId, profileId))) return []

  const { data: rows } = await admin
    .from('event_cohosts')
    .select('profile_id, status')
    .eq('event_id', eventId)
    .in('status', ['invited', 'accepted'])
    .order('invited_at', { ascending: true })
  const list = (rows ?? []) as { profile_id: string; status: 'invited' | 'accepted' }[]
  if (list.length === 0) return []

  const { data: profiles } = await admin
    .from('profiles')
    .select('id, handle, display_name, avatar_url')
    .in('id', list.map((r) => r.profile_id))
  const byId = new Map(
    ((profiles ?? []) as { id: string; handle: string | null; display_name: string | null; avatar_url: string | null }[]).map(
      (p) => [p.id, p],
    ),
  )

  return list.map((r) => {
    const p = byId.get(r.profile_id)
    return {
      profileId: r.profile_id,
      handle: p?.handle ?? null,
      displayName: p?.display_name || 'A member',
      avatarUrl: p?.avatar_url ?? null,
      status: r.status,
    }
  })
}

// Returns an ActionResult rather than void. It used to return silently on BOTH refusals (not
// signed in, not the host) and on a failed delete, so a cohost row that could not be removed
// looked exactly like one that had been: the caller awaited nothing it could read. Both call
// sites now surface the reason (HYG-010's admin row-action error-feedback audit).
export async function removeCohost(
  eventId: string,
  slug: string,
  cohostProfileId: string,
): Promise<ActionResult> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to manage cohosts.')

  const admin = createAdminClient()
  if (!(await isEventHost(eventId, profileId))) return fail('Only the host can remove a cohost.')

  const { error } = await admin
    .from('event_cohosts')
    .delete()
    .eq('event_id', eventId)
    .eq('profile_id', cohostProfileId)
  if (error) return fail(safeErrorMessage(error))

  revalidateEvent(slug)
  return ok()
}

// ── Transfer host ───────────────────────────────────────────────────────────────
// The current host (or platform staff, ADR-841 — seeded listings especially need an operator
// to hand an event to its real organizer) hands the event to another member. The OUTGOING
// host, when there is one, is kept on as a cohost so they retain co-management and are never
// locked out of their own event. A staff caller who was never the host does not gain a cohost
// seat from transferring.
export async function transferEventHost(
  eventId: string,
  slug: string,
  handle: string,
): Promise<ActionResult<void>> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to transfer the host role.')

  const cleaned = handle.trim().replace(/^@/, '').toLowerCase()
  if (!cleaned) return fail('Enter a name or @handle.')

  const admin = createAdminClient()
  if (!(await isEventHost(eventId, profileId))) {
    return fail('Only the current host can transfer the host role.')
  }

  // The outgoing host (null on a hostless seeded listing) — read BEFORE the handover so
  // they can be kept on as a cohost afterwards.
  const { data: ev } = await admin
    .from('events')
    .select('host_id')
    .eq('id', eventId)
    .maybeSingle()
  if (!ev) return fail('This event no longer exists.')
  const outgoingHostId = ev.host_id ?? null

  const { data: target } = await admin
    .from('profiles')
    .select('id')
    .eq('handle', cleaned)
    .maybeSingle()
  if (!target) return fail('We could not find that member.')
  if (target.id === outgoingHostId) return fail('They are already the host.')

  // Hand over the host seat.
  const { error: upErr } = await admin
    .from('events')
    .update({ host_id: target.id })
    .eq('id', eventId)
  if (upErr) {
    console.error('[transferEventHost]', upErr.message)
    return fail('Could not transfer the host role. Please try again.')
  }

  // The new host no longer needs a cohost row; the OUTGOING host (when one existed and is
  // not the new host) gains one so they keep co-management. A 23505 (already a cohost) on
  // the insert is fine to ignore.
  await admin.from('event_cohosts').delete().eq('event_id', eventId).eq('profile_id', target.id)
  if (outgoingHostId && outgoingHostId !== target.id) {
    const { error: insErr } = await admin
      .from('event_cohosts')
      .insert({ event_id: eventId, profile_id: outgoingHostId, added_by: profileId })
    if (insErr && insErr.code !== '23505') {
      console.error('[transferEventHost cohost]', insErr.message)
    }
  }

  revalidateEvent(slug)
  return ok()
}

// ── RSVP depth (EVENTS-REWORK A1) ──────────────────────────────────────────────
// The Invite's Join column writes maybe / +1 names / approval / waitlist through
// the frozen rsvp-depth data layer. Self-authorized: every call only ever touches
// the caller's own RSVP row (the lib upserts on (event_id, profile_id)). The DB
// capacity trigger still has the final say on going vs waitlist, so we never
// pre-check capacity here. Approval routing is derived server-side inside the
// action (existing row keeps its status; a first RSVP opens 'pending' iff the
// event requires approval) — the client's approvalStatus field is ignored.

const RSVP_DEPTH_STATUSES: RsvpStatus[] = ['going', 'not_going', 'maybe', 'waitlist']

export async function setEventRsvpDepth(
  eventId: string,
  slug: string,
  args: {
    status: RsvpStatus
    plusOneNames?: string[]
    declineReason?: string | null
    approvalStatus?: 'none' | 'pending' | 'approved'
  },
): Promise<{ ok: boolean }> {
  const profileId = await getMyProfileId()
  if (!profileId) return { ok: false }
  if (!RSVP_DEPTH_STATUSES.includes(args.status)) return { ok: false }

  // Approval routing is SERVER-derived; args.approvalStatus is deliberately ignored. The old
  // mapping only defended 'approved' (self-approval past the queue, ADR-274) but passed 'none'
  // through — so on an approval-required event a caller could skip the host's queue outright,
  // and a guest already 'pending' could re-call with 'none' and self-admit. Derivation matches
  // the sibling flows (events/actions.ts derives via eventRequiresApproval; the signed-out
  // guest RPC derives in SQL): an EXISTING row keeps its status (an approved guest editing
  // their +1s is not re-queued; a pending guest cannot shed the queue), and a FIRST RSVP opens
  // 'pending' exactly when the event requires approval. Invited-guest queue-skip stays a
  // host-side act (approveEventRsvp) — the client-supplied 'approved' never worked anyway.
  const admin = createAdminClient()
  const { data: existingRsvp } = await admin
    .from('event_rsvps')
    .select('id, approval_status, status, plus_ones')
    .eq('event_id', eventId)
    .eq('profile_id', profileId)
    .maybeSingle()
  const existingRow = existingRsvp as {
    id: string
    approval_status: ApprovalStatus | null
    status: string | null
    plus_ones: number | null
  } | null
  const existingApproval = existingRow?.approval_status ?? null
  // A row that is not currently in (maybe / not_going) never cleared the gate unless the host
  // approved it, so joining from there asks again, exactly as setRsvpStatus does.
  const isIn = existingRow?.status === 'going' || existingRow?.status === 'waitlist'
  const joining = args.status === 'going' || args.status === 'waitlist'
  const approvalStatus: ApprovalStatus =
    existingApproval && (isIn || !joining || existingApproval !== 'none')
      ? existingApproval
      : (await eventRequiresApproval(eventId)) ? 'pending' : 'none'

  // SCAN-697: the same gate every other seat-taking path consults (lib/events/rsvp-gate.ts). A
  // cancelled or finished event takes nothing; a closed booking window refuses a NEW going answer
  // and any plus-one increase, and never traps someone who wants to leave.
  const gate = await eventOpenForRsvp(admin, eventId)
  if (!gate.open) return { ok: false }
  if (args.status !== 'not_going' && !(await canAnswerCircleEvent(admin, eventId, profileId))) return { ok: false }
  const plusOneNames = (args.plusOneNames ?? [])
    .map((n) => String(n ?? '').trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, MAX_PLUS_ONES)
  const wasGoing = existingRow?.status === 'going'
  const currentPlusOnes = existingRow?.plus_ones ?? 0
  if (!gate.windowOpen) {
    if (args.status === 'going' && !wasGoing) return { ok: false }
    if (plusOneNames.length > currentPlusOnes) return { ok: false }
  }

  // setRsvp returns null when the upsert failed. That result used to be discarded, so a failed
  // write still fell through to revalidate + a silent success: the member watched the control
  // flip to "Going" and the host never got the RSVP. Report the outcome so the caller can keep
  // the UI honest, and only revalidate when something actually changed.
  const db = await createClient()
  let freed = false
  if (existingRow && wasGoing && args.status !== 'going') {
    const left = await leaveSeat(
      db,
      existingRow.id,
      { status: 'going', approval_status: existingApproval },
      { status: args.status, plus_ones: 0 },
    )
    if (left.error) return { ok: false }
    freed = left.freed
  }
  const saved = await setRsvp(db, {
    eventId,
    profileId,
    status: args.status,
    plusOneNames,
    declineReason: args.declineReason,
    approvalStatus,
  })
  // A freed seat goes to the next person even if saving the note beside it failed.
  if (freed) {
    const promoted = await promoteFromWaitlist(eventId).catch((e) => { console.error('[events waitlist]', e); return null })
    if (promoted) await notifyPromotedSeat(promoted, eventId).catch((e) => console.error('[events waitlist notify]', e))
  }
  if (!saved) return { ok: false }

  // The host hears about a new request, or a new yes, once (LIVE-4810). Editing plus-ones is
  // neither, and of two first answers sent together only the one that made the row speaks.
  if (joining && !isIn && (existingRow || saved.created)) {
    const kind = approvalStatus === 'pending' ? 'rsvp_request' : saved.status === 'going' ? 'rsvp_going' : null
    const { data: ev } = kind
      ? await admin.from('events').select('host_id, host_space_id, space_id, title').eq('id', eventId).maybeSingle()
      : { data: null }
    const recipient = ev ? await rsvpRecipient(admin, ev).catch(() => null) : null
    if (ev && kind && recipient && recipient !== profileId) await notifyEventPeople([recipient], profileId, kind, eventId, hostRsvpLine(kind, ev.title))
  }

  revalidateEvent(slug)
  revalidatePath('/events', 'layout')
  return { ok: true }
}

// Host approves one pending RSVP (approval-required events). Host/cohost only.
export async function approveEventRsvp(eventId: string, slug: string, guestProfileId: string) {
  const profileId = await getMyProfileId()
  if (!profileId) return

  if (!(await isEventHost(eventId, profileId)) && !(await isEventCohost(eventId, profileId)))
    return

  if (!(await approveRsvp(eventId, guestProfileId))) return
  // Tell them — same reason the manage-console path does (its comment: without the notice the
  // gate is a trap). This path approves by profile, and the notice helper wants the ROW id, so
  // resolve it; best-effort, the approval itself already landed.
  try {
    const admin = createAdminClient()
    const { data: row } = await admin
      .from('event_rsvps')
      .select('id')
      .eq('event_id', eventId)
      .eq('profile_id', guestProfileId)
      .maybeSingle()
    if (row?.id) await sendRsvpApprovedNotice(eventId, row.id)
  } catch {
    // swallow — the notice is best-effort.
  }
  revalidateEvent(slug)
}

// ── Event Dispatch (ADR-255) ──────────────────────────────────────────────────
// A host's update about one event. The base action always posts to the event
// page; the host may also send it as a Dispatch (rides the existing rail with an
// event badge + push fan-out) and/or text the group (SMS, gated/unbuilt per
// ADR-256 — the data layer records the flag and sends nothing). Host/cohost only;
// the frozen composeEventDispatch data layer does the channel fan-out.
export async function postEventDispatch(
  eventId: string,
  slug: string,
  args: {
    title?: string | null
    body: string
    toDispatch?: boolean
    toSms?: boolean
    /** Email the guest list too (ADR-255 email channel; per-guest preference-gated). */
    toEmail?: boolean
  },
): Promise<ActionResult<{ status: 'ok' | 'send-failed' }>> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to post an update.')

  const isAuthor =
    (await isEventHost(eventId, profileId)) || (await isEventCohost(eventId, profileId))
  if (!isAuthor) return fail('Only the host or a cohost can post an update.')

  const body = (args.body ?? '').trim()
  if (!body) return fail('Write something to send first.')

  // The access-tier seam (ADR-836): once a personally-hosted event ends, the OUTREACH
  // channels (Dispatch rail + push, email, SMS) lock for a personal-tier author, or the
  // event page composer would bypass the Message Attendees lock. A plain page post stays
  // allowed in every state: it is content on the event page, not a send to the list.
  if (args.toDispatch || args.toSms || args.toEmail) {
    const access = await loadEventCrmAccess(eventId)
    if (!access.canMessage) return fail(eventCrmLockedError())
  }

  // 2026-09-05 (scan2 L5-05): the result used to be dropped, so a failed page-side write still
  // returned ok() and a thrown fan-out returned "could not post" for an update that WAS posted.
  // The data layer now reports a status, and this returns it: a failed write is a failure with
  // nothing sent; a failed send after the write is ok with status 'send-failed' so the composer
  // can say the update is on the page and the send did not go out.
  let res: ComposeEventDispatchResult
  try {
    res = await composeEventDispatch({
      eventId,
      authorId: profileId,
      title: args.title?.trim() || null,
      body,
      toPage: true,
      toDispatch: !!args.toDispatch,
      toSms: !!args.toSms,
      toEmail: !!args.toEmail,
      eventUrl: `/events/${slug}`,
    })
  } catch (e) {
    console.error('[postEventDispatch]', e)
    return fail('Could not post your update. Please try again.')
  }
  if (res.status === 'write-failed') {
    return fail('Could not post your update. Please try again.')
  }

  revalidateEvent(slug)
  return ok({ status: res.status })
}
