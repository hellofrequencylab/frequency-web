'use server'

// THE FEATURE BUILDER HAND-OVER (LIVE-2481). Three ways to finish a builder, none of them a new sign-in system: a
// member who is signed in saves straight into the feature; a visitor sends themselves the beta's magic link
// (sendSignupLink) or continues with Google (signInWithGoogle). For a visitor the draft waits in the hold cookie and
// app/finish/[feature]/route.ts returns public posts for identity review after sign-in.

import { redirect } from 'next/navigation'
import { signInWithGoogle, sendSignupLink } from '@/app/sign-in/actions'
import { getMyProfileId } from '@/lib/auth'
import { BOT_CHECK_FIELD, botCheckToken } from '@/lib/auth/bot-check'
import { feature as featureEntry, finishHref, isFeatureId, type FeatureId } from './catalog'
import { cleanDraft, parseDraft } from './draft'
import { needsPublicationReview, reviewedAccount } from './publication'
import { finishReview } from './publication-io'
import { applyFeature } from './apply'
import { writeFeatureHold } from './hold'
import { saveFeatureDraft } from './draft-io'
import { track } from '@/lib/analytics/track'
import { captureLead } from '@/app/join/(induction)/lead-actions'

const LOST = 'We could not read that. Check the steps above and try again.'

type FinishResult = { ok: true; liveHref: string | null } | { ok: false; error: string }
export type ClaimResult = { ok: true; email: string } | { ok: false; error: string }

function read(formData: FormData): { feature: FeatureId; draft: NonNullable<ReturnType<typeof parseDraft>> } | null {
  const f = formData.get('feature')
  if (!isFeatureId(f)) return null
  const draft = parseDraft(f, formData.get('draft'))
  return draft ? { feature: f, draft } : null
}

/** A signed-in member: save it now. */
export async function finishSignedIn(formData: FormData): Promise<FinishResult> {
  const profileId = await getMyProfileId()
  if (!profileId) return { ok: false, error: 'Your session ended. Sign in and try again.' }
  const got = read(formData)
  if (!got) return { ok: false, error: LOST }
  if (needsPublicationReview(got.feature) && !reviewedAccount(profileId, formData)) {
    return { ok: false, error: 'Your signed-in account changed. Reload and review the account before publishing.' }
  }
  const destination = formData.get('publishAs')
  const result = await applyFeature(profileId, got.feature, got.draft, typeof destination === 'string' ? destination : undefined)
  const reviewed = parseDraft(got.feature, formData.get('review'))
  if (result.ok && needsPublicationReview(got.feature) && reviewed) {
    // A bookkeeping failure must never ask someone to publish the same event a second time.
    await finishReview(got.feature, reviewed).catch(() => undefined)
  }
  // SCAN-1368: a signed-in member's build counts as a finish too. Never fails the save.
  if (result.ok) await track('featurebuilder.finished', { feature: got.feature, via: 'signed_in' }, profileId).catch(() => false)
  return result
}

/** "Email me a link". The draft waits in the hold and on the server under the typed address (SCAN-1368); the link signs
 *  them in and lands on the finish route, which finds the draft on any browser signed in with that address. */
// authz-ok: public by design, it is a sign-in door. The send is sendSignupLink (per-IP and per-mailbox throttles); the writes are the caller's own httpOnly hold cookie and one service-role feature_drafts row under the address they typed, read back only for a signed-in session with that same address.
export async function claimFeatureWithEmail(formData: FormData): Promise<ClaimResult> {
  const email = String(formData.get('email') ?? '').trim()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return { ok: false, error: 'Enter a full email address.' }
  const got = read(formData)
  if (!got) return { ok: false, error: LOST }
  await writeFeatureHold(got)
  const tz = formData.get('tz')
  // A failed save never stops the claim: the hold cookie still carries the draft in this browser.
  await saveFeatureDraft({ feature: got.feature, email, draft: got.draft, tz: typeof tz === 'string' ? tz : null })
  const send = new FormData()
  send.set('email', email)
  send.set('next', finishHref(got.feature))
  // The invisible bot check (SEC-047) rides through: sendSignupLink refuses a send without it once the check is on.
  const token = botCheckToken(formData)
  if (token) send.set(BOT_CHECK_FIELD, token)
  const sent = await sendSignupLink(send)
  return sent.ok ? { ok: true, email } : { ok: false, error: sent.error }
}

/** "Continue with Google". Ends in a redirect to Google, so it is a plain form action. */
// authz-ok: public by design, it is a sign-in door. The redirect is signInWithGoogle (per-IP throttle); the only write is the caller's own httpOnly hold cookie.
export async function claimFeatureWithGoogle(formData: FormData): Promise<void> {
  const got = read(formData)
  if (!got) {
    const f = formData.get('feature')
    redirect(isFeatureId(f) ? `${featureEntry(f).href}?e=draft` : '/')
  }
  await writeFeatureHold(got)
  const send = new FormData()
  send.set('next', finishHref(got.feature))
  await signInWithGoogle(send)
}

/** "Save my draft" (owner 2026-12-10: "Make sure they know they can save their event draft / post later. Don't let them
 *  bounce without getting their email"). The address a visitor gives part way through a builder, or in the leave
 *  prompt: it opens their signup lead (capture_signup_lead, source feature_funnel, with the first-touch attribution the
 *  proxy stamped, so a local-groups link stays credited) and keeps the draft under it, even half typed, so the come-back
 *  reminders (lib/feature-builder/draft-recovery-io.ts) can bring them back to finish. No link is sent and nothing goes
 *  live: the finish is still the sign-in at the end. Step 1 on the lead keeps it out of the generic "finish setting up
 *  your account" note (lib/crm/signup-lead-recovery.ts needs step 2), so the draft reminders are the only follow-up. */
// authz-ok: public by design, it is the builder's own save. The lead write is capture_signup_lead through the session client (an anon SECURITY DEFINER function, throttled per IP inside captureLead); the draft row is written only once that capture succeeded, under the address the visitor typed, and is read back only for a signed-in session with that same address.
export async function saveFeatureDraftForLater(formData: FormData): Promise<ClaimResult> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return { ok: false, error: 'Enter a full email address.' }
  const f = formData.get('feature')
  if (!isFeatureId(f)) return { ok: false, error: LOST }
  const text = formData.get('draft')
  let raw: unknown = {}
  try { raw = typeof text === 'string' && text.length <= 12_000 ? JSON.parse(text) : {} } catch { raw = {} }
  const draft = cleanDraft(f, raw)
  const lead = await captureLead({
    email,
    step: 1,
    source: 'feature_funnel',
    payload: { feature: f, saved_draft: true, title: draft.title ?? draft.name ?? '', place: draft.place ?? '', date: draft.date ?? '' },
  })
  if (!lead.ok) return { ok: false, error: 'We could not save that just now. Try again in a minute.' }
  const tz = formData.get('tz')
  await saveFeatureDraft({ feature: f, email, draft, tz: typeof tz === 'string' ? tz : null })
  await track('featurebuilder.saved', { feature: f }).catch(() => false)
  return { ok: true, email }
}
