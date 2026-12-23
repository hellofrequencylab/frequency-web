'use server'

import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCallerProfile } from '@/lib/auth'
import { sendDispatchNotificationEmail } from '@/lib/email'
import { resolveSendGate } from '@/lib/comms/send-gate'
import type { PreferenceSubject } from '@/lib/notification-preferences'
import { sendPushToProfile } from '@/lib/push'
import { atLeastRole } from '@/lib/core/roles'
import { resolvePlaceTreeProfileIds, type PlaceType } from '@/lib/messaging/place-tree'
import { readAudiencePages, AUDIENCE_PAGE_SIZE, AUDIENCE_ID_BATCH } from '@/lib/messaging/audience-pages'
import { logDispatchRecipients, type DispatchRecipientRow } from '@/lib/messaging/dispatch-log'
import { assertCanBroadcastTo } from '@/lib/messaging/broadcast-scope'

// Role-ladder comparison — single source in lib/core/roles.
const hasRole = atLeastRole

// SCAN-721: recipients reached at once inside the fan-out. Each one costs an auth read, the send
// gate, an email enqueue and a push; a dozen in flight keeps a hub-sized audience inside the
// route's maxDuration without hammering the mail queue.
const FAN_OUT_CHUNK = 12

async function getCallerProfileId(): Promise<string | null> {
  const p = await getCallerProfile()
  return p?.id ?? null
}

/** Only someone who can open the Dispatch may like, comment or vote on it (LIVE-4640). */
async function assertCanOpenDispatch(dispatchId: string, profileId: string): Promise<void> {
  // Loaded only here: publishing a Dispatch never needs it.
  const { viewerMayOpenDispatch } = await import('@/lib/events/dispatch-audience')
  if (!(await viewerMayOpenDispatch(dispatchId, profileId))) throw new Error('This Dispatch is not available to you.')
}

function makeExcerpt(body: string): string {
  return body.replace(/[#*_`[\]]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200)
}

export async function createAndPublishDispatch(fd: FormData) {
  const caller = await getCallerProfile()
  if (!caller || !hasRole(caller.community_role, 'host')) throw new Error('Unauthorized')

  const title          = (fd.get('title') as string)?.trim()
  const body           = (fd.get('body') as string)?.trim()
  const dispatch_type  = (fd.get('dispatch_type') as string) || 'post'
  const audience_scope = fd.get('audience_scope') as string
  const audience_id    = (fd.get('audience_id') as string)?.trim()

  const isGlobal = audience_scope === 'global'
  if (!title || !body) throw new Error('Missing required fields')
  // Association guard, shared with the operator edit path (SCAN-749): a janitor+ tier may
  // broadcast anywhere; everyone else only to a circle, hub or region they lead.
  await assertCanBroadcastTo(caller, audience_scope, audience_id)

  const excerpt = makeExcerpt(body)
  const admin   = createAdminClient()

  // audience_id is nullable for global in the DB (dispatch_global_tier migration).
  const { data: dispatch, error } = await admin
    .from('dispatches')
    .insert({
      title,
      body,
      excerpt,
      dispatch_type,
      audience_scope,
      audience_id:  isGlobal ? null : audience_id,
      author_id:    caller.id,
      status:       'published',
      published_at: new Date().toISOString(),
    })
    .select('id')
    .single()

  if (error) throw new Error(error.message)

  revalidatePath('/nearby')
  revalidatePath('/feed')

  // The email + push fan-out, registered with the platform through after() (SCAN-721). It used to be
  // a bare floating promise, which a serverless instance can freeze the moment the action returns,
  // so some members never got the email or push and no recipient rows were logged. after() keeps the
  // invocation alive past the response; the work runs in bounded chunks and each chunk's ledger rows
  // are written as they finish, so a run that still hits the route's maxDuration keeps what landed.
  after(async () => {
    try {
      const { data: authorProfile } = await admin
        .from('profiles')
        .select('display_name')
        .eq('id', caller.id)
        .maybeSingle()
      const authorName = authorProfile?.display_name ?? 'A host'
      const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'
      const dispatchUrl = `${appUrl}/nearby/${dispatch.id}`

      // Resolve WHO to reach. Global is every active member; a place scope resolves through the
      // shared place-tree walker (the same path a campaign to `circle:/hub:/nexus:<id>` uses), so the
      // Dispatch and a campaign to the same scope agree on the recipient set.
      let profileIds: string[] = []
      if (isGlobal) {
        const profiles = await readAudiencePages((after) => {
          const q = admin.from('profiles').select('id').eq('is_active', true)
            .order('id').limit(AUDIENCE_PAGE_SIZE)
          return after ? q.gt('id', after) : q
        })
        profileIds = profiles.map((p) => p.id)
      } else if (audience_scope === 'circle' || audience_scope === 'hub' || audience_scope === 'nexus') {
        profileIds = await resolvePlaceTreeProfileIds({ type: audience_scope as PlaceType, id: audience_id })
      }
      profileIds = [...new Set(profileIds)]
      if (!profileIds.length) return
      const profiles: { id: string; display_name: string | null; auth_user_id: string | null }[] = []
      for (let offset = 0; offset < profileIds.length; offset += AUDIENCE_ID_BATCH) {
        const { data, error } = await admin.from('profiles').select('id, display_name, auth_user_id')
          .in('id', profileIds.slice(offset, offset + AUDIENCE_ID_BATCH))
        if (error || !data) throw new Error('Could not read the complete dispatch audience')
        profiles.push(...data)
      }
      if (!profiles.length) return

      // The Circle this Dispatch is from, so a member who muted it in /settings is skipped on both
      // channels. The gate only consults the per-subject mute when the send names its subject
      // (meta-scan B9 D2); a hub/nexus/global Dispatch has no mutable subject and passes none.
      const subject: PreferenceSubject | undefined =
        !isGlobal && audience_scope === 'circle' && audience_id
          ? { subjectType: 'circle', subjectId: audience_id }
          : undefined

      // Per-recipient ledger (CRM Phase 5): record the send-gate outcome for each channel so the
      // Dispatch appears in the messaging control panel. Writing it is fire-safe (never breaks a send).
      const reachOne = async (profile: (typeof profiles)[number]): Promise<DispatchRecipientRow[]> => {
        const recipientRows: DispatchRecipientRow[] = []
        if (!profile.auth_user_id) return recipientRows

        // EMAIL — route through the unified send-gate (suppression + consent + preference), the one
        // seam every outbound send passes. It replaces the ad-hoc shouldSend check so a suppressed or
        // consent-revoked address is honored here too.
        const { data: { user } } = await admin.auth.admin.getUserById(profile.auth_user_id)
        const email = user?.email ?? null
        const gate = await resolveSendGate(profile.id, 'email', 'dispatches', { email, subject })
        if (gate.allowed && email) {
          try {
            await sendDispatchNotificationEmail({ to: email, recipientName: profile.display_name ?? 'there', recipientProfileId: profile.id, authorName, dispatchTitle: title, excerpt, dispatchUrl })
            recipientRows.push({ dispatch_id: dispatch.id, profile_id: profile.id, channel: 'email', status: 'sent', reason: null, email })
          } catch (sendErr) {
            recipientRows.push({ dispatch_id: dispatch.id, profile_id: profile.id, channel: 'email', status: 'failed', reason: sendErr instanceof Error ? sendErr.message.slice(0, 200) : 'send failed', email })
          }
        } else if (email) {
          // Denied by the gate: record WHY (suppressed vs pref/consent off) without sending.
          recipientRows.push({ dispatch_id: dispatch.id, profile_id: profile.id, channel: 'email', status: gate.reason === 'suppressed' ? 'suppressed' : 'skipped', reason: gate.reason, email })
        }

        // PUSH — sendPushToProfile runs the same gate internally and returns how many were delivered.
        const pushed = await sendPushToProfile(profile.id, {
          title: `📡 ${title}`,
          body:  excerpt || `New dispatch from ${authorName}`,
          url:   `/nearby/${dispatch.id}`,
          tag:   `dispatch-${dispatch.id}`,
        }, 'dispatches', { subject })
        recipientRows.push({ dispatch_id: dispatch.id, profile_id: profile.id, channel: 'push', status: pushed > 0 ? 'sent' : 'skipped', reason: pushed > 0 ? null : 'no delivery (gate off or no subscription)', email: null })
        return recipientRows
      }

      for (let i = 0; i < profiles.length; i += FAN_OUT_CHUNK) {
        const chunk = profiles.slice(i, i + FAN_OUT_CHUNK)
        const settled = await Promise.allSettled(chunk.map(reachOne))
        const rows = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
        for (const r of settled) if (r.status === 'rejected') console.error('[createAndPublishDispatch] recipient failed:', r.reason)
        if (rows.length) await logDispatchRecipients(rows)
      }
    } catch (err) {
      console.error('[createAndPublishDispatch] email fan-out failed:', err)
    }
  })
}

export async function toggleDispatchLike(dispatchId: string) {
  const profileId = await getCallerProfileId()
  if (!profileId) throw new Error('Unauthorized')
  await assertCanOpenDispatch(dispatchId, profileId)

  const admin = createAdminClient()

  const { data: existing } = await admin
    .from('dispatch_likes')
    .select('id')
    .eq('dispatch_id', dispatchId)
    .eq('profile_id', profileId)
    .maybeSingle()

  // Surface a failed write so the optimistic like button rolls back (it catches
  // a throw) instead of showing a like/unlike that never landed.
  if (existing) {
    const { error } = await admin.from('dispatch_likes').delete().eq('id', existing.id)
    if (error) throw new Error('Could not update your like')
  } else {
    const { error } = await admin.from('dispatch_likes').insert({ dispatch_id: dispatchId, profile_id: profileId })
    if (error) throw new Error('Could not update your like')
  }

  revalidatePath(`/nearby/${dispatchId}`)
}

// Returns the created comment (with its author) so the client can render it
// immediately — the comment list seeds from a server snapshot that never
// refreshed after a post, so without this the new comment stayed invisible and
// re-submits duped it.
export type DispatchComment = {
  id: string
  body: string
  created_at: string
  author: { id: string; display_name: string; handle: string; avatar_url: string | null }
}

export async function addDispatchComment(dispatchId: string, body: string): Promise<DispatchComment> {
  const profileId = await getCallerProfileId()
  if (!profileId) throw new Error('Unauthorized')

  const trimmed = body.trim()
  if (!trimmed || trimmed.length > 2000) throw new Error('Invalid comment')
  await assertCanOpenDispatch(dispatchId, profileId)

  const admin = createAdminClient()
  const { data, error } = await admin.from('dispatch_comments').insert({
    dispatch_id: dispatchId,
    author_id:   profileId,
    body:        trimmed,
  })
    .select(`id, body, created_at, author:profiles!author_id ( id, display_name, handle, avatar_url )`)
    .single()
  if (error || !data) throw new Error(error?.message ?? 'Could not post your comment')

  revalidatePath(`/nearby/${dispatchId}`)
  return data as unknown as DispatchComment
}

export async function deleteDispatchComment(commentId: string, dispatchId: string) {
  const profileId = await getCallerProfileId()
  if (!profileId) throw new Error('Unauthorized')

  const admin = createAdminClient()
  const { error } = await admin
    .from('dispatch_comments')
    .delete()
    .eq('id', commentId)
    .eq('author_id', profileId) // only own comments
  if (error) throw new Error(error.message)

  revalidatePath(`/nearby/${dispatchId}`)
}

export async function castVote(optionId: string, dispatchId: string) {
  const profileId = await getCallerProfileId()
  if (!profileId) throw new Error('Unauthorized')
  await assertCanOpenDispatch(dispatchId, profileId)

  const admin = createAdminClient()

  // Get all option IDs for this dispatch first
  const { data: options } = await admin
    .from('dispatch_poll_options')
    .select('id')
    .eq('dispatch_id', dispatchId)
  const optionIds = (options ?? []).map((o: { id: string }) => o.id)
  if (!optionIds.includes(optionId)) throw new Error('Invalid option')

  // Check if user already voted on any option for this dispatch
  const { data: existingVote } = await admin
    .from('dispatch_poll_votes')
    .select('id, option_id')
    .eq('profile_id', profileId)
    .in('option_id', optionIds)
    .maybeSingle()

  // Surface a failed write so the optimistic poll UI rolls back (it catches a
  // throw) instead of showing a vote that never landed.
  if (existingVote) {
    if (existingVote.option_id === optionId) {
      // Toggle off (unvote)
      const { error } = await admin.from('dispatch_poll_votes').delete().eq('id', existingVote.id)
      if (error) throw new Error('Could not record your vote')
    } else {
      // Switch vote to new option
      const { error: delError } = await admin.from('dispatch_poll_votes').delete().eq('id', existingVote.id)
      if (delError) throw new Error('Could not record your vote')
      const { error: insError } = await admin.from('dispatch_poll_votes').insert({ option_id: optionId, profile_id: profileId })
      if (insError) throw new Error('Could not record your vote')
    }
  } else {
    const { error } = await admin.from('dispatch_poll_votes').insert({ option_id: optionId, profile_id: profileId })
    if (error) throw new Error('Could not record your vote')
  }

  revalidatePath(`/nearby/${dispatchId}`)
}
