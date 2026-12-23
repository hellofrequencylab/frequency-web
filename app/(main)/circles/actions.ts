'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { getMyProfileId } from '@/lib/auth'
import { circleInviteToken, joinCircleAsMember, leaveCircleAsMember } from '@/lib/circles/join'
import { rateLimitOk } from '@/lib/rate-limit'
import { sendInviteEmail } from '@/lib/email'
import { SITE_URL } from '@/lib/site'
import { getCircleCapabilities } from '@/lib/core/load-capabilities'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { suggestCircleDraft, fallbackCircleSuggestion, type CircleSuggestion } from '@/lib/ai/circle-spark'
import { safeWritingQuestions } from '@/lib/ai/writing-coach'
import { planCircleEdit } from '@/lib/ai/circle-edit'
import {
  getCircleDraft,
  type CircleDraft,
} from '@/lib/circles/draft'
import type { FieldChange } from '@/lib/studio/kernel/redraw'

// One address, nothing else: no spaces, exactly one at sign, a dotted domain.
const SINGLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Signed-in authors receive planning questions, with no generated name or About.
export async function suggestCircle(
  interest: string,
  type: 'in-person' | 'online',
): Promise<CircleSuggestion> {
  const safeType: 'in-person' | 'online' = type === 'online' ? 'online' : 'in-person'
  const profileId = await getMyProfileId()
  if (!profileId) return fallbackCircleSuggestion(interest, safeType)
  const ai = await suggestCircleDraft({ interest, type: safeType, profileId })
  return { name: '', about: '', questions: safeWritingQuestions(ai) }
}

/**
 * Join a circle. The member-facing Server Action: the caller is the session, and the body lives in
 * joinCircleAsMember (lib/circles/join.ts). It takes NO `invited` flag (SCAN-774): a Server Action
 * is a public POST endpoint, and an argument any client can pass is not an invite. The one caller
 * that holds an invite (the /q resolver) calls the helper directly, after checking the code's minter.
 */
export async function joinCircle(circleId: string, circleSlug: string): Promise<ActionResult> {
  const myProfileId = await getMyProfileId()
  if (!myProfileId) return fail('Sign in to join a circle.')

  const res = await joinCircleAsMember(myProfileId, circleId, { invited: false })
  if ('error' in res) return res

  revalidatePath('/circles')
  revalidatePath('/feed')
  redirect(`/circles/${circleSlug}`)
}

// ── Host invite link ──────────────────────────────────────────────────────────
// Whoever manages the circle can generate an invite link for it.
//
// THE GATE IS `circle.editSettings`, NOT `circles.host_id`. This control and inviteByEmail below
// are the two halves of one card ("Invite a friend"), rendered behind the same capability, so they
// have to answer the same question. Checking the host FK here meant a circle-scoped Admin
// (ADR-1014), a janitor, or the guide/mentor who leads the parent hub could email an invite but
// not copy a link — the same person, the same card, two different answers.
//
// It RETURNS a result instead of throwing: a thrown server-action error reaches the client as an
// opaque digest, which is how the old host-only refusal became invisible to the person it refused.

export async function createHostInviteLink(
  circleId: string,
  replace = false,
): Promise<ActionResult<{ token: string }>> {
  const myProfileId = await getMyProfileId()
  if (!myProfileId) return fail('Sign in to create an invite link.')

  // Same gate as the Host Tools UI and as inviteByEmail: host + circle admins + janitors +
  // area guides/mentors.
  const caps = await getCircleCapabilities(circleId)
  if (!caps.has('circle.editSettings')) return fail('You do not manage this circle.')

  const admin = createAdminClient()

  const { data: circle } = await admin
    .from('circles')
    .select('id')
    .eq('id', circleId)
    .maybeSingle()
  if (!circle) return fail('Circle not found.')

  const token = await circleInviteToken(circleId, myProfileId, { replace: replace === true })
  if (!token) return fail('Could not create an invite link. Try again in a moment.')

  revalidatePath(`/circles`)
  return ok({ token })
}

// Invite someone to a circle by email: create a fresh invite link and send it
// through the durable email queue (the spine). Host-only.
export async function inviteByEmail(
  circleId: string,
  email: string,
): Promise<{ ok: boolean; error?: string }> {
  const myProfileId = await getMyProfileId()
  if (!myProfileId) return { ok: false, error: 'Not signed in.' }

  const clean = email.trim().toLowerCase()
  // SCAN-693: one real address, not any string with an at sign in it.
  if (!clean || clean.length > 254 || !SINGLE_EMAIL_RE.test(clean)) {
    return { ok: false, error: 'Enter a valid email address.' }
  }

  // Same gate as the Host Tools UI: host + janitors + area guides/mentors.
  const caps = await getCircleCapabilities(circleId)
  if (!caps.has('circle.editSettings')) {
    return { ok: false, error: 'You do not manage this circle.' }
  }

  // SCAN-693: the invite goes out on the transactional lane, which welcome mail shares, and the
  // only gate was the host capability any self-made host holds. Twenty a day per host, then a
  // sentence; the second budget keys on the circle so one host cannot spend it across circles.
  if (
    !(await rateLimitOk('circle:invite-email', myProfileId, 20, '1 d')) ||
    !(await rateLimitOk('circle:invite-email:circle', circleId, 40, '1 d'))
  ) {
    return { ok: false, error: 'You have sent today’s invites. Share the invite link instead, or try again tomorrow.' }
  }

  const admin = createAdminClient()
  const { data: circle } = await admin
    .from('circles')
    .select('name')
    .eq('id', circleId)
    .maybeSingle()
  if (!circle) return { ok: false, error: 'Circle not found.' }

  const { data: me } = await admin
    .from('profiles')
    .select('display_name')
    .eq('id', myProfileId)
    .maybeSingle()

  // SCAN-693: reuse the circle's live invite link; every email used to mint a fresh row that was
  // never deactivated, so invite_links grew with every send.
  const token = await circleInviteToken(circleId, myProfileId)
  if (!token) return { ok: false, error: 'Could not send that invite. Try again in a moment.' }

  // The link survives a queue failure, so the Host is told the email did not go and what still works. It
  // used to say "Sent". Suppression is enforced at the outbox drain (sendRawEmail).
  try {
    await sendInviteEmail({
      to: clean,
      inviterName: me?.display_name ?? 'A member',
      contextName: circle.name,
      contextKind: 'circle',
      inviteUrl: `${SITE_URL}/join/${token}`,
    })
  } catch (e) {
    console.error('[inviteByEmail] invite email enqueue failed', e)
    return { ok: false, error: 'That invite did not send. Try again, or copy the invite link and send it yourself.' }
  }

  return { ok: true }
}

// ── Edit re-entry: the redraw (ADR-450 §2 · ADR-994 · ADR-996) ────────────────────────────────
//
// The Guided section of a Circle's Inspector rail runs over the LIVE Circle. Today it coaches only:
// Vera asks planning questions and writes nothing, so a redraw reports no changes and there is
// nothing to put back (the undo action and its path maps were removed with no caller, HYG-247).

/** What one Circle redraw did: what moved, what the pins held, and the previous values of
 *  exactly the changed paths. */
export interface CircleRedrawResult {
  questions?: string[]
  changes: FieldChange[]
  kept: string[]
  before: Record<string, unknown>
}

/** The gate every Circle authoring action re-checks: circle.editSettings (host + janitors +
 *  scope leaders), the same capability the rail itself is gated on. */
async function authorCircle(
  circleId: string,
): Promise<{ draft: CircleDraft; profileId: string } | { error: string }> {
  const profileId = await getMyProfileId()
  if (!profileId) return { error: 'Not signed in' }
  const caps = await getCircleCapabilities(circleId)
  if (!caps.has('circle.editSettings')) return { error: 'You do not manage this circle.' }
  const draft = await getCircleDraft(circleId)
  if (!draft) return { error: 'Circle not found.' }
  return { draft, profileId }
}

/** Re-check author access, then coach the requested change without persisting model fields. */
export async function redrawCircleAction(circleId: string, input: { mood?: string | null; directions?: string | null; locked?: readonly string[] }): Promise<ActionResult<CircleRedrawResult>> {
 const gate = await authorCircle(circleId)
 if ('error' in gate) return fail(gate.error)
 const advice = await planCircleEdit({ request: input.directions ?? '', circle: { name: gate.draft.name, identity: gate.draft.about ?? '' }, profileId: gate.profileId })
 return ok({ questions: safeWritingQuestions(advice), changes: [], kept: [], before: {} })
}

/** Leave a Circle. Returns the failure so the menu can say so; it used to send the member away as if it worked. */
export async function leaveCircle(circleId: string): Promise<ActionResult> {
  const myProfileId = await getMyProfileId()
  if (!myProfileId) return fail('Sign in again to leave this Circle.')

  const left = await leaveCircleAsMember(myProfileId, circleId)
  if ('error' in left) return left

  revalidatePath('/circles')
  revalidatePath('/feed')
  return ok()
}
