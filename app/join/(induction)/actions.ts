'use server'

// Funnels induction server actions (ADR-068 → ADR-1090). Formerly
// app/onboarding/beta/actions.ts. Everything rides profiles.meta (no migration) —
// and the STORED keys deliberately keep their beta_ names (`meta.beta.*`, the
// `fq_beta_seq` cookie, the `beta_*` cohort tags): they are data already written
// to members and browsers (repo convention: beta_audit_log). Unlike the legacy
// completeOnboarding (which blind-overwrites meta on a fresh '{}'), these MERGE
// so an earlier stamp and the completion stamp don't clobber each other.

import { redirect, unstable_rethrow } from 'next/navigation'
import { cookies } from 'next/headers'
import { briefError, log } from '@/lib/log'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { mergeProfileMeta } from '@/lib/profiles/meta'
import { stampFunnelFromLead } from '@/lib/onboarding/funnel-stamp'
import { pickHomeRegion } from '@/lib/onboarding/home-region'
import { uploadProfileImage } from '@/lib/storage/profile-images'
import { sendWelcomeEmail } from '@/lib/email'
import { sanitizeProfileInput } from '@/lib/profile-input'
import { rememberFacts } from '@/lib/ai/memory'
import { postWelcomeForMember } from '@/lib/onboarding/welcome'
import { ensureMemberCodes } from '@/lib/qr/member-codes'
import { track } from '@/lib/analytics/track'
import { FUNNEL_INDUCTION_VERSION, BETA_MEMBERS_GET_CREW } from '@/lib/onboarding/funnel-script'
import {
  PENDING_INDUCTION_COOKIE,
  PENDING_INDUCTION_MAX_AGE,
  clampBeat,
  clearPendingInduction,
  type InductionData,
} from './pending-induction'
import { finishProblem, HANDLE_TAKEN, withFreeHandle } from './free-handle'
import { hasEffectivelyOnboarded } from '@/lib/onboarding/onboarded'
import { resolveFunnel } from '@/lib/funnels/resolve'
import { funnelGrant } from '@/lib/funnels/definitions'
import { adoptPractice } from '@/lib/practices'
import { grantFoundingStatus } from '@/lib/founding/status'
import { awardZaps } from '@/lib/zaps'
import { funnelLanding, isSafeInAppPath } from '@/lib/funnels/destination'
import type { FunnelDestination } from '@/lib/funnels/definitions'
import { personaTag, isPersonaId, DEFAULT_PERSONA } from '@/lib/onboarding/personas'
import { archetypeTag, resolveArchetype } from '@/lib/audience/archetypes'
import { enrollInNurture } from '@/lib/nurture/enroll'
import { getSequenceByPersona } from '@/lib/nurture/store'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { assignTag } from '@/lib/traits/tags'
import { resolveAcquisition, stampAcquisitionTag } from '@/lib/attribution/server'
import { applyReferralAttribution, applyEntryPointConversion } from '@/lib/qr/referral'
import { persistAcquisition } from '@/lib/attribution/acquisition'
import { runClaimOnJoin, type ClaimOnJoinSession } from '@/lib/onboarding/claim-on-join'
import { markLeadConverted } from './lead-actions'
import type { Json } from '@/lib/database.types'

/** The Funnel the member arrived through (cookie set by the induction). The cookie
 *  KEEPS its `fq_beta_seq` name: 30-day cookies stamped before the rename are still
 *  in browsers mid-flight, and renaming it would drop their cohort + grants. */
async function readFunnelSlug(): Promise<string | null> {
  try {
    return (await cookies()).get('fq_beta_seq')?.value ?? null
  } catch {
    return null
  }
}

/** Consume-and-clear the sequence cookie once induction has completed. The cohort tag and any funnel
 *  GRANTS have already read it by this point, so clearing it prevents a stale 30-day cookie from
 *  re-applying a durable grant (Founding Member + Crew) to a LATER, unrelated signup in the same browser
 *  (e.g. a shared/kiosk device), or retroactively to a returning member who re-runs the default induction.
 *  Best-effort: matches the fq_pending_induction consume-and-clear lifecycle. Path '/' matches how the
 *  induction set it client-side. */
async function clearFunnelCookie(): Promise<void> {
  try {
    ;(await cookies()).set('fq_beta_seq', '', { path: '/', maxAge: 0 })
  } catch {
    /* clearing is best-effort; a failure never blocks completion */
  }
}

/** Stamp the cohort's marketing tag on the member (best-effort; never blocks).
 *  Resolves through the DB layer so versions built in the wizard stamp THEIR tag,
 *  not the default's. */
async function tagFunnelCohort(profileId: string, seqSlug: string | null): Promise<void> {
  if (!seqSlug) return
  try {
    await assignTag(profileId, (await resolveFunnel(seqSlug)).marketingTag)
  } catch {
    /* tagging is best-effort */
  }
}

/** The PRIMARY persona the member chose at intake (cookie set by the induction / lead
 *  flow). Drives meta.persona — the single value the site + Vera read to tailor. */
async function readPersonaSlug(): Promise<string | null> {
  try {
    const v = (await cookies()).get('fq_persona')?.value ?? null
    return isPersonaId(v) ? v : null
  } catch {
    return null
  }
}

/** EVERY persona the member selected at intake (the picker is multi-select). Each is
 *  tagged at completion; the first is the primary (readPersonaSlug). Falls back to the
 *  primary alone when the multi cookie is absent (older links / lead flows). */
async function readPersonaSlugs(): Promise<string[]> {
  try {
    const v = (await cookies()).get('fq_personas')?.value ?? ''
    return v.split(',').map((s) => s.trim()).filter((s) => isPersonaId(s))
  } catch {
    return []
  }
}

/** The archetype the member's arrival follow-up answer maps to (fq_archetype cookie, ADR-1715). Resolved
 *  against the PRIMARY persona so a stale answer from a persona they later unpicked is dropped. Internal
 *  only: stored at meta.archetype and as an archetype_<id> tag, never shown to the member and never sent
 *  to a pixel. Skipping is allowed, so null is the common case. */
async function readArchetype(personaSlug: string | null): Promise<string | null> {
  try {
    return resolveArchetype(personaSlug, (await cookies()).get('fq_archetype')?.value ?? null)
  } catch {
    return null
  }
}

/** Stamp the archetype's marketing tag (best-effort; never blocks). */
async function tagArchetype(profileId: string, archetype: string | null): Promise<void> {
  const key = archetypeTag(archetype)
  if (!key) return
  try {
    await assignTag(profileId, key)
  } catch {
    /* tagging is best-effort */
  }
}

/** Stamp the persona's marketing tag on the member (best-effort; never blocks). */
async function tagPersona(profileId: string, personaSlug: string | null): Promise<void> {
  const key = personaTag(personaSlug)
  if (!key) return
  try {
    await assignTag(profileId, key)
  } catch {
    /* tagging is best-effort */
  }
}

/** The interest choices the member ticked on the niche funnel's Beat-1 cards
 *  (fq_interests cookie, set by the induction — survives the deferred sign-in
 *  round-trip). Each is a registered `interest_*` marketing tag so the picks are
 *  segmentable. The regex fences the values so only well-formed keys are trusted. */
async function readInterestTags(): Promise<string[]> {
  try {
    const v = (await cookies()).get('fq_interests')?.value ?? ''
    return v
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^interest_[a-z0-9]+$/.test(s))
      .slice(0, 8)
  } catch {
    return []
  }
}

/** Stamp each selected interest tag on the member (best-effort; an unregistered or
 *  typo'd key simply skips and never blocks onboarding). */
async function tagInterests(profileId: string): Promise<void> {
  for (const key of await readInterestTags()) {
    try {
      await assignTag(profileId, key, { source: 'onboarding', context: { question: 'interests' } })
    } catch {
      /* tagging is best-effort */
    }
  }
}

/**
 * Cue future onboarding (owner directive): enroll the finished member into the nurture / onboarding
 * sequence for their PRIMARY persona (ADR-131), in addition to the persona tags. Best-effort, idempotent
 * (the enrollment has a unique (sequence_id, contact_id) constraint), and NEVER blocks onboarding.
 *
 * When the primary persona has no enabled sequence yet, it falls back to the DEFAULT persona's sequence
 * so a member still gets a sensible onboarding series; when neither exists it is a clean no-op. The
 * nurture runner sends to a CRM contact row, so this resolves (or creates) the member's contact first.
 */
async function enrollPersonaOnboarding(profileId: string, email: string, primaryPersona: string): Promise<void> {
  try {
    // Choose the persona whose sequence exists + is enabled; fall back to the default persona's series.
    let persona = primaryPersona
    const primarySeq = await getSequenceByPersona(primaryPersona)
    if (!primarySeq || !primarySeq.sequence.enabled) {
      if (primaryPersona === DEFAULT_PERSONA) return // already the default; nothing enabled to enroll into
      const fallback = await getSequenceByPersona(DEFAULT_PERSONA)
      if (!fallback || !fallback.sequence.enabled) return
      persona = DEFAULT_PERSONA
    }

    // Resolve the member's CRM contact (the nurture cron sends to a contact row). Prefer the row already
    // linked to this profile, then the one matching their email, and only create one when none exists.
    const admin = createAdminClient()
    const { data: byProfile } = await admin.from('contacts').select('id').eq('profile_id', profileId).maybeSingle()
    let contactId = (byProfile as { id: string } | null)?.id ?? null
    if (!contactId) {
      // ROOT-scoped email fallback: the member's platform contact lives in the root space (the signup
      // trigger links profile_id there). Per-space tenancy (ADR-624) makes an unscoped email lookup a
      // multi-row throw hazard, so scope to root. byProfile above usually resolves first.
      const rootId = await loadRootSpaceId()
      const { data: byEmail } = rootId
        ? await admin.from('contacts').select('id').eq('space_id', rootId).eq('email', email.toLowerCase()).maybeSingle()
        : { data: null }
      contactId = (byEmail as { id: string } | null)?.id ?? null
    }
    if (!contactId) {
      const { data: inserted } = await admin
        .from('contacts')
        // source keeps its stored value ('onboarding_beta') so contact rows stay one segment.
        .insert({ email, profile_id: profileId, consent_state: 'unknown', source: 'onboarding_beta', last_seen_at: new Date().toISOString() })
        .select('id')
        .maybeSingle()
      contactId = (inserted as { id: string } | null)?.id ?? null
    }
    if (!contactId) return

    await enrollInNurture({ contactId, email, persona })
  } catch {
    /* enrollment is best-effort; a failure must never block onboarding */
  }
}

/** During the Beta, comp every new member the paid **Crew tier** (full gamification) —
 *  membership is the entitlement axis, the ONLY thing this touches. The legacy
 *  `community_role='crew'` write is gone (PB.1i): endorsement/display now reads the
 *  tier (lib/season-ranks `isEndorsed`), and the role value is retired by migration
 *  20260612060000. Only upgrades free-tier members; they can downgrade anytime via
 *  /upgrade. Writes use the admin client (RLS). */
async function grantBetaCrew(authUserId: string) {
  if (!BETA_MEMBERS_GET_CREW) return
  await createAdminClient()
    .from('profiles')
    .update({ membership_tier: 'crew' })
    .eq('auth_user_id', authUserId)
    .eq('membership_tier', 'free')
}

/**
 * Apply any one-time GRANTS a funnel confers on the accounts that finish it, keyed by the
 * ?seq slug the fq_beta_seq cookie carried through signup (FUNNEL_GRANTS, not email — the
 * email is unknown at authoring time). The `randy` donor funnel honors every finisher as a
 * Founding Member and comps them Crew.
 *
 * Best-effort + idempotent, so it NEVER blocks onboarding: grantFoundingStatus is a no-op on
 * an already-active founder, and the Crew comp is a guarded upsert that only lifts a free member.
 * The Crew comp here is INDEPENDENT of BETA_MEMBERS_GET_CREW so the funnel's promise holds even
 * after that beta-wide flag flips off at launch.
 */
async function applyFunnelGrants(seqSlug: string | null, authUserId: string, profileId: string): Promise<void> {
  const grant = funnelGrant(seqSlug)
  if (!grant) return
  try {
    if (grant.crew) {
      await createAdminClient()
        .from('profiles')
        .update({ membership_tier: 'crew' })
        .eq('auth_user_id', authUserId)
        .eq('membership_tier', 'free')
    }
    if (grant.founding) {
      // Durable Founding Member status: an active founding_members row + is_founding_member,
      // which lights the gold Founder badge beside their Member badge. No charge (reserve-now,
      // charge-at-graduation invariant in lib/founding/status).
      await grantFoundingStatus({ profileId, kind: 'member' })
    }
    if (grant.zaps && grant.zaps > 0) {
      // A one-time welcome bonus (the Feature funnel's "join now, get N Zaps"). Idempotent per
      // (profile, seq): applyFunnelGrants runs on both the new-member and returning-member paths,
      // so guard on an existing funnel_bonus ledger row before awarding again.
      const admin = createAdminClient()
      const { data: existing } = await admin
        .from('zap_transactions')
        .select('id')
        .eq('profile_id', profileId)
        .eq('action_type', 'funnel_bonus')
        .eq('metadata->>seq', seqSlug ?? '')
        .maybeSingle()
      if (!existing) {
        await awardZaps(profileId, grant.zaps, { actionType: 'funnel_bonus', metadata: { seq: seqSlug } })
      }
    }
    if (grant.practiceSlug) {
      // ADOPT THE FUNNEL'S PRACTICE, so the timer it lands on has something to run.
      //
      // 🔴 THE HALF THAT MAKES THE DESTINATION WORK. app/(main)/on-air/page.tsx renders
      // "Nothing on your list yet — adopt a practice first" when `practices.length === 0`, so
      // pointing the breathwork funnel at /on-air without this would swap one wrong landing
      // (the feed) for an emptier one. Both halves ship together or neither should.
      //
      // Resolved by SLUG here rather than stored as a uuid in the funnel definition, which is
      // pure data with no database access. A slug that matches nothing resolves to null and
      // this is a no-op — the member still lands on the timer with whatever they hold, and a
      // renamed practice can never fail a signup.
      //
      // Idempotent by construction: adoptPractice is a no-op over an already-active row (it is
      // the one chokepoint that enforces the active-adoption cap), so the returning-member path
      // through applyFunnelGrants cannot double-adopt or reset a term the member chose.
      const { data: row } = await createAdminClient()
        .from('practices')
        .select('id')
        .eq('slug', grant.practiceSlug)
        .maybeSingle()
      const practiceId = (row as { id: string } | null)?.id
      if (practiceId) await adoptPractice(profileId, practiceId)
    }
  } catch (err) {
    console.error('[funnels] grant failed:', err)
  }
}

type Meta = Record<string, Json>

async function readMeta(
  supabase: Awaited<ReturnType<typeof createClient>>,
  authUserId: string,
): Promise<{ id: string | null; meta: Meta }> {
  // 2026-09-05 (scan2 L6-09): also returns the profile id, which the meta merge below is keyed by.
  const { data } = await supabase
    .from('profiles')
    .select('id, meta')
    .eq('auth_user_id', authUserId)
    .single()
  return { id: (data?.id as string | undefined) ?? null, meta: (data?.meta as Meta) ?? {} }
}

/**
 * The induction write, shared by the authed path (completeInduction) and the
 * deferred path (finalizePendingInduction). Persists identity + place + intent,
 * stamps onboarding complete, seeds Vera's memory, and fires the welcome email.
 * Requires an authenticated user; does NOT redirect (callers decide where to go).
 */
async function writeInduction(data: InductionData): Promise<void> {
  const { displayName, handle, bio, avatarUrl } = sanitizeProfileInput(data)
  const intent = data.intent.trim().slice(0, 500)
  const interests = data.interests.trim().slice(0, 200)
  const heardAbout = data.heardAbout.trim().slice(0, 120)
  const location = data.location.trim().slice(0, 160)
  const seqSlug = await readFunnelSlug()
  const personaSlug = await readPersonaSlug()
  const personaSlugs = await readPersonaSlugs()
  // Primary first, then any other personas they also picked (multi-select), de-duped.
  const allPersonas = Array.from(new Set([...(personaSlug ? [personaSlug] : []), ...personaSlugs]))
  const archetype = await readArchetype(personaSlug)
  // How they first reached us (ADR-095) — resolved from the attribution cookies.
  const acquisition = await resolveAcquisition()

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { id: metaProfileId, meta } = await readMeta(supabase, user.id)
  const beta = (meta.beta as Meta) ?? {}

  // 2026-09-05 (scan2 L6-09): the identity columns and the meta keys used to go in ONE update that
  // spread the whole meta read back over the row. Now the columns go first (handle uniqueness decides
  // that outcome), then ONLY the induction keys are merged server-side. The read above still supplies
  // the prior persona / beta values these keys fall back to; no other key is carried back.
  const { error } = await supabase
    .from('profiles')
    .update({
      display_name: displayName,
      handle,
      bio: bio || null,
      avatar_url: avatarUrl || null,
    })
    .eq('auth_user_id', user.id)

  if (error) {
    // 23505 = unique_violation: handle claimed between the live check and submit.
    if (error.code === '23505') {
      throw new Error(HANDLE_TAKEN)
    }
    throw new Error(error.message)
  }

  if (!metaProfileId) throw new Error('Profile not found')

  // LIVE-3226: the home region, so "This week in <region>" (Thursdays) reaches this member. The old /onboarding
  // wrote it at Step 3; this join never did. Fills a blank only, and never blocks the join.
  try {
    const { data: regions } = await supabase.from('nexus_regions').select('id, slug')
    const regionId = pickHomeRegion(location, (regions ?? []) as { id: string; slug: string }[])
    if (regionId) {
      await supabase.from('profiles').update({ nexus_region_id: regionId }).eq('id', metaProfileId).is('nexus_region_id', null)
    }
  } catch (e) {
    console.error('[join] home region', e)
  }

  const { error: metaErr } = await mergeProfileMeta(supabase, metaProfileId, {
    onboarding_completed: true,
    // First-touch acquisition record (utm / referrer / landing / channel).
    acquisition: (acquisition as unknown as Json),
    // WHO they said they are at intake (ADR-125) — the spine the site + Vera read
    // to tailor the experience. Cookie wins; falls back to any prior value.
    persona: personaSlug ?? ((meta.persona as string | undefined) ?? null),
    // Every persona they picked (the picker is multi-select); primary is `persona`.
    personas: (allPersonas.length ? allPersonas : ((meta.personas as Json) ?? null)) as Json,
    // The arrival follow-up's archetype (ADR-1715), beside the persona. Internal; never blanks one.
    archetype: archetype ?? ((meta.archetype as string | undefined) ?? null),
    beta: {
      ...beta,
      version: FUNNEL_INDUCTION_VERSION,
      intent: intent || null,
      interests: interests || null,
      heard_about: heardAbout || null,
      // The audience sequence they arrived through — recorded for segmentation.
      sequence: seqSlug ?? (beta.sequence as string | undefined) ?? null,
      location: location ? { label: location, lat: data.lat, lng: data.lng } : null,
      completed_at: new Date().toISOString(),
    },
  })
  if (metaErr) throw new Error(metaErr)

  // The inviter's name (when this member arrived via a personal code), for the
  // welcome email's utility-framed "say hi" line. Set after attribution below.
  let inviterName: string | null = null

  // Seed Vera's memory so she already knows who just arrived — their interests,
  // what they came for, where they are (AI-VERA §5). Member-provided, best-effort;
  // never blocks onboarding.
  const { data: prof } = await supabase
    .from('profiles')
    .select('id')
    .eq('auth_user_id', user.id)
    .maybeSingle()
  if (prof?.id) {
    // Every account gets its QR code the moment it has a handle (owner directive).
    // Fire-and-forget: a provisioning hiccup never blocks onboarding — the invite
    // and /codes surfaces lazily re-provision as the fallback.
    ensureMemberCodes(prof.id as string, handle).catch((e) => console.error('[member-codes]', e))
    const interestList = interests.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 10)
    await rememberFacts(prof.id, {
      interests: interestList,
      goals: intent ? [intent] : [],
      neighborhood: location || null,
    })
    // Activation-funnel instrumentation (ADR-075): the head of the new-member
    // funnel. Best-effort; never blocks onboarding. Name + handle are required to
    // get here, so profile is "completed" by our funnel's definition.
    await track('onboarding.induction_completed', { hasAvatar: !!avatarUrl, hasIntent: !!intent }, prof.id)
    await track('profile.completed', { hasAvatar: !!avatarUrl }, prof.id)
    await tagFunnelCohort(prof.id, seqSlug)
    // Apply any grants the arriving funnel confers (FUNNEL_GRANTS, keyed on seqSlug): the
    // `randy` donor funnel makes the finisher a Founding Member + comps Crew. Best-effort.
    await applyFunnelGrants(seqSlug, user.id, prof.id as string)
    // Consume-and-clear the sequence cookie now that its tag + grants are applied, so it cannot leak a
    // durable grant onto a later signup on this browser.
    await clearFunnelCookie()
    // Tag every persona they selected (multi-select); each tag is registered + idempotent.
    for (const p of allPersonas) await tagPersona(prof.id as string, p)
    await tagArchetype(prof.id as string, archetype)
    // Tag the event-host interests they ticked on the niche funnel (segmentation).
    await tagInterests(prof.id as string)
    // Cue future onboarding: enroll the member into their PRIMARY persona's nurture / onboarding sequence
    // (ADR-131), on top of the tags. Best-effort + idempotent; never blocks onboarding. Uses the member's
    // email (required for the nurture send); no-op when they somehow have none.
    if (user.email) await enrollPersonaOnboarding(prof.id as string, user.email, allPersonas[0] ?? DEFAULT_PERSONA)
    // The funnel finished, so the lead row this induction opened (ADR-959) stops being a lead:
    // stamping it converted is what keeps the recovery job from mailing a member who is already
    // in. No-op when they never gave an email early. Best-effort — never blocks onboarding.
    await markLeadConverted(prof.id as string).catch(() => {})
    // The invite link's region, area, Channel and source, from the lead row onto the member (LIVE-2234).
    await stampFunnelFromLead(createAdminClient(), supabase, prof.id as string, user.email, meta)
    await stampAcquisitionTag(prof.id, acquisition)
    // Referral attribution (ADR-095) — apply the `fq_ref` cookie the /q resolver
    // drops when someone scans a member's personal code: set referred_by_profile_id,
    // credit the referrer (invite_accepted zaps), and record the conversion +
    // first-touch acquisition on the canonical column. MUST run BEFORE grantJoinZaps
    // (inside postWelcomeForMember) so the newcomer's referred_join_bonus lands. The
    // legacy completeOnboarding path does the same; the beta path had silently
    // skipped it, so scanned referrals were never credited. Best-effort — never
    // blocks onboarding (each fn is internally idempotent + clears its cookie).
    await applyReferralAttribution(prof.id as string).catch(() => {})
    await applyEntryPointConversion(prof.id as string).catch(() => {})
    await persistAcquisition(prof.id as string).catch(() => {})
    // CLAIM-ON-JOIN (SCAN-743): redeem the Space lead-grab this member scanned in on, log the claim
    // touchpoint on any sealed lead holding this email, attach guest event seats, and pay the
    // connector join reward. The same helper completeOnboarding uses; that page has redirected here
    // since FUNNEL_INDUCTION_ACTIVE, so without this call every live signup dropped all four. Runs
    // after acquisition and before the welcome; every step inside is fail-safe and never blocks.
    await runClaimOnJoin(prof.id as string, user.email, supabase as unknown as ClaimOnJoinSession).catch(() => {})
    // Name the inviter for the welcome email when this member joined through a
    // personal code (attribution just set referred_by). Best-effort personalization.
    try {
      const admin = createAdminClient()
      const { data: refRow } = await admin
        .from('profiles')
        .select('referred_by_profile_id')
        .eq('id', prof.id)
        .maybeSingle()
      const refId = (refRow as { referred_by_profile_id: string | null } | null)?.referred_by_profile_id
      if (refId) {
        const { data: inviter } = await admin.from('profiles').select('display_name').eq('id', refId).maybeSingle()
        inviterName = (inviter as { display_name: string | null } | null)?.display_name ?? null
      }
    } catch {
      // personalization is a nicety, never a blocker
    }
    // Welcome the new member from Vera — one quiet join line in the feed plus a
    // personal notification (ADR-231). Called unconditionally now: postWelcomeForMember
    // is idempotent (a reward_grants lock posts at most once per member), so dropping the
    // old `!onboarding_completed` gate is what lets a member who was flagged onboarded by
    // an earlier path (but never got a line) finally receive one, without any double-post.
    postWelcomeForMember(prof.id, displayName, handle).catch(() => {})
  }

  if (user.email) {
    sendWelcomeEmail({ to: user.email, displayName, inviterName }).catch(() => {})
  }

  // Beta: every new member comes in as Crew (full game), free.
  await grantBetaCrew(user.id)
}

/**
 * Authed path: a signed-in, not-yet-completed member who lands on the induction.
 * Writes, then hands off to Vera's onboarding lightbox over the feed.
 */
export async function completeInduction(data: InductionData, destination?: FunnelDestination): Promise<{ error: string }> {
  try {
    await writeInduction(data)
  } catch (err) {
    unstable_rethrow(err)
    log.error('join.complete_failed', { error: briefError(err) })
    return { error: finishProblem(err) }
  }
  // The induction is finished, so the resume cookie has nothing left to resume. Cleared BEFORE the
  // redirect below, which throws. See the PENDING_INDUCTION_COOKIE header: this is the signed-in
  // completion path, and it is the one that used to leave the stash behind.
  await clearPendingInduction()
  // Hand off to Vera (ADR-066 Phase D): drop them straight into the feed (the real
  // product) with her onboarding lightbox over it. She already has their
  // interests/intent in memory + meta.beta, so the lightbox continues the thread
  // instead of opening cold. One-tap escape to /circles always remains.
  //
  // NICHE funnels (ADR-funnels) admit the new member to a niche-relevant section instead.
  // funnelLanding re-validates the destination HERE (where the redirect actually fires) and
  // fails closed to the Vera welcome for a waitlist / absent / unsafe url, so the General
  // funnel is unchanged and no attacker-influenced value can open-redirect off-site.
  redirect(funnelLanding(destination, '/feed?welcome=vera'))
}

// authz-ok: intentionally PUBLIC + anonymous — the induction runs signed-out by definition. The
// only write is the fq_pending_induction cookie on the caller's OWN browser, length-clamped field
// by field; no database touch, no cross-user read.
/**
 * Park the induction in progress: the answers so far plus the beat they are on.
 *
 * Called at EVERY beat (so a return visit resumes) and again in front of sign-in (so the answers
 * survive the auth round-trip, which is what this action was originally written for). The avatar
 * is parked separately in localStorage by the client and uploaded at /complete.
 */
export async function stashPendingInduction(data: Omit<InductionData, 'avatarUrl'>) {
  const payload: InductionData = {
    displayName: (data.displayName ?? '').slice(0, 120),
    handle: (data.handle ?? '').slice(0, 40),
    bio: (data.bio ?? '').slice(0, 200),
    avatarUrl: '',
    location: (data.location ?? '').slice(0, 160),
    lat: data.lat ?? null,
    lng: data.lng ?? null,
    intent: (data.intent ?? '').slice(0, 500),
    interests: (data.interests ?? '').slice(0, 200),
    heardAbout: (data.heardAbout ?? '').slice(0, 120),
    beat: clampBeat(data.beat),
  }
  ;(await cookies()).set(PENDING_INDUCTION_COOKIE, JSON.stringify(payload), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: PENDING_INDUCTION_MAX_AGE,
  })
}

/** Has the signed-in caller already completed onboarding? Decides write vs merge. The same question /join
 *  asks (LIVE-4647): by the flag alone, a long-standing member who never got it had their handle replaced
 *  and their bio and photo blanked. A failed read throws, because "new" is the answer that overwrites. */
async function callerAlreadyOnboarded(): Promise<boolean> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return false
  const { data, error } = await supabase
    .from('profiles')
    .select('meta, current_season_zaps, lifetime_gems')
    .eq('auth_user_id', user.id)
    .maybeSingle()
  if (error) throw new Error('We could not read your profile just now. Your answers are saved.')
  return hasEffectivelyOnboarded({ meta: data?.meta, currentSeasonZaps: data?.current_season_zaps, lifetimeGems: data?.lifetime_gems })
}

/** Union two comma-separated lists: existing order kept, new ones appended,
 *  case-insensitive dedupe. Used to merge interests without losing any. */
function mergeCsv(existing: string, incoming: string): string {
  const out: string[] = []
  const seen = new Set<string>()
  for (const part of `${existing},${incoming}`.split(',')) {
    const v = part.trim()
    if (!v) continue
    const key = v.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(v)
  }
  return out.slice(0, 20).join(', ')
}

/**
 * Returning member re-ran the Funnel intake: intelligently MERGE whatever new info
 * they entered into their existing profile. New non-empty values win; a blank
 * field never wipes existing data; interests are unioned; handle is left untouched
 * (unique identity). Never deletes good info.
 */
async function mergeInduction(data: InductionData): Promise<void> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, meta, handle, display_name')
    .eq('auth_user_id', user.id)
    .maybeSingle()
  if (!profile) return

  const meta = (profile.meta as Meta) ?? {}
  const beta = (meta.beta as Meta) ?? {}
  const seqSlug = await readFunnelSlug()
  const personaSlug = await readPersonaSlug()
  const personaSlugs = await readPersonaSlugs()
  const allPersonas = Array.from(new Set([...(personaSlug ? [personaSlug] : []), ...personaSlugs]))
  const archetype = await readArchetype(personaSlug)

  const clean = sanitizeProfileInput(data)
  const newDisplayName = clean.displayName?.trim()
  const newBio = clean.bio?.trim()
  const newAvatar = clean.avatarUrl?.trim()
  const newIntent = data.intent.trim().slice(0, 500)
  const newInterests = data.interests.trim().slice(0, 200)
  const newHeardAbout = data.heardAbout.trim().slice(0, 120)
  const newLocation = data.location.trim().slice(0, 160)
  const mergedInterests = mergeCsv(typeof beta.interests === 'string' ? beta.interests : '', newInterests)

  // 2026-09-05 (scan2 L6-09): these are the induction keys only, merged server-side below; the whole
  // `meta` read is no longer spread back over the row.
  const mergedMeta: Meta = {
    onboarding_completed: true,
    // New persona choice wins; never blanks an existing one (ADR-125).
    persona: personaSlug ?? ((meta.persona as string | undefined) ?? null),
    personas: (allPersonas.length ? allPersonas : ((meta.personas as Json) ?? null)) as Json,
    // The arrival follow-up's archetype (ADR-1715), beside the persona. Internal; never blanks one.
    archetype: archetype ?? ((meta.archetype as string | undefined) ?? null),
    beta: {
      ...beta,
      version: FUNNEL_INDUCTION_VERSION,
      intent: newIntent || (beta.intent ?? null),
      interests: mergedInterests || (beta.interests ?? null),
      heard_about: newHeardAbout || (beta.heard_about ?? null),
      location: newLocation
        ? { label: newLocation, lat: data.lat, lng: data.lng }
        : (beta.location ?? null),
      merged_at: new Date().toISOString(),
    },
  }

  // Only set top-level fields when the new value is non-empty (never blank out
  // existing data). Handle is identity + unique, so it is never changed on a merge.
  const columns = {
    ...(newDisplayName ? { display_name: newDisplayName } : {}),
    ...(newBio ? { bio: newBio } : {}),
    ...(newAvatar ? { avatar_url: newAvatar } : {}),
  }
  if (Object.keys(columns).length) {
    const { error } = await supabase.from('profiles').update(columns).eq('auth_user_id', user.id)
    if (error) throw new Error(error.message)
  }
  const { error: metaErr } = await mergeProfileMeta(supabase, profile.id as string, mergedMeta)
  if (metaErr) throw new Error(metaErr)

  // Vera merges these with what the member still lets her remember. Replaying
  // beta.interests from the profile would restore facts they explicitly forgot.
  const interestList = newInterests.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 10)
  await rememberFacts(profile.id as string, {
    interests: interestList,
    goals: newIntent ? [newIntent] : [],
    neighborhood: newLocation || null,
  }).catch(() => {})

  for (const p of allPersonas) await tagPersona(profile.id as string, p)
  await tagArchetype(profile.id as string, archetype)
  // Tag the event-host interests they ticked on the niche funnel (segmentation).
  await tagInterests(profile.id as string)
  // A returning member who re-ran the intake also converted whatever lead row this browser opened
  // (ADR-959) — same reason as the new-member path: do not mail a recovery note to someone who is
  // already inside. Best-effort.
  await markLeadConverted(profile.id as string).catch(() => {})

  // Safety net for the deferred/merge path: a returning member who reaches /complete may have
  // been flagged onboarded by an earlier path that NEVER posted their join line. Idempotency
  // (reward_grants lock) means this posts the line only if it was never posted — so a member
  // who was silently skipped finally gets their notice, and one who already has it is untouched.
  const mergeHandle = (profile.handle as string | null) ?? ''
  const mergeName = newDisplayName || (profile.display_name as string | null) || mergeHandle
  if (mergeHandle) postWelcomeForMember(profile.id as string, mergeName, mergeHandle).catch(() => {})

  // Beta: a returning member who was still on the Member tier comes up to Crew.
  await grantBetaCrew(user.id)
  // Apply the arriving funnel's grants too, so a returning member who re-runs the `randy`
  // funnel is still honored as a Founding Member + comped Crew (idempotent, best-effort).
  await applyFunnelGrants(seqSlug, user.id, profile.id as string)
  // Consume-and-clear the sequence cookie (see writeInduction) so a stale slug can't retroactively
  // re-grant Founding Member + Crew to a returning member re-running the default induction.
  await clearFunnelCookie()
}

/**
 * Upload the avatar the signed-out induction parked (as a data URL) once the
 * member is authed. Runs server-side via the service role: the browser client can
 * lack a session right after the magic-link hop, which makes a client-side storage
 * upload run as `anon` and fail the owner-INSERT RLS policy — the reason a real
 * member's onboarding photo silently never landed. Best-effort: returns null on
 * any problem so finishing onboarding never blocks on the photo.
 */
export async function uploadPendingAvatar(dataUrl: string): Promise<string | null> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return null
    const m = /^data:([^;,]+)[^,]*,(.*)$/.exec(dataUrl)
    if (!m) return null
    const contentType = m[1] || 'image/jpeg'
    const bytes = new Uint8Array(Buffer.from(m[2], 'base64'))
    return await uploadProfileImage(user.id, bytes, contentType, 'avatar')
  } catch {
    return null
  }
}

/** The /join entry's answers for the signed-in caller, read back from their own unconverted beta lead row
 *  (SCAN-1363), or null. The row is found by the address the magic link just proved (the caller's auth email), never by anything the
 *  caller sends, so it can only ever be their own. Service role: signup_leads has no member read policy. */
async function inductionFromLead(provenEmail: string | null | undefined): Promise<InductionData | null> {
  try {
    const email = provenEmail?.trim().toLowerCase()
    if (!email) return null
    const { data: lead } = await createAdminClient()
      .from('signup_leads')
      .select('display_name, handle, payload')
      .eq('email', email)
      .eq('source', 'beta_induction')
      .is('converted_at', null)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    const row = lead as { display_name: string | null; handle: string | null; payload: Record<string, unknown> | null } | null
    const displayName = (row?.display_name ?? '').trim()
    const handle = (row?.handle ?? '').trim()
    if (!displayName || !handle) return null
    const location = typeof row?.payload?.location === 'string' ? row.payload.location : ''
    return {
      displayName: displayName.slice(0, 120),
      handle: handle.slice(0, 40),
      bio: '',
      avatarUrl: '',
      location: location.slice(0, 160),
      lat: null,
      lng: null,
      intent: '',
      interests: '',
      heardAbout: '',
      beat: 0,
    }
  } catch {
    return null
  }
}

/** Clear the `pending_induction` flag sendSignupLink stamped (SCAN-1363), so no later sign-in lands on
 *  /join/complete. Best-effort: the seams also only honour it on a new account. */
async function clearPendingInductionFlag(): Promise<void> {
  try {
    await (await createClient()).auth.updateUser({ data: { pending_induction: null } })
  } catch {
    /* best-effort */
  }
}

/**
 * Deferred path, step 2 (now authed, at /join/complete): read the
 * parked answers + uploaded avatar. A brand-new account is written in full; a
 * returning member's answers are MERGED into their existing profile (new info
 * harvested, blanks ignored). Then clear the cookie.
 */
export async function finalizePendingInduction(
  avatarUrl: string | null,
  destinationUrl?: string,
): Promise<{ ok: boolean; error?: string; startOver?: boolean; merged?: boolean; target?: string }> {
  const store = await cookies()
  const raw = store.get(PENDING_INDUCTION_COOKIE)?.value
  const { data: { user: caller } } = await (await createClient()).auth.getUser()
  if (!caller) return { ok: false, error: 'Unauthorized' }

  let data: InductionData
  if (!raw) {
    // ANOTHER BROWSER (SCAN-1363): the link was opened where the cookie is not. The entry saved the same
    // name, handle and town on the lead row as it went (captureLead / updateLead), so finish from that.
    const fromLead = await inductionFromLead(caller.email)
    if (!fromLead) return { ok: false, startOver: true, error: 'We could not find your answers.' }
    data = fromLead
  } else {
    try {
      data = JSON.parse(raw) as InductionData
    } catch {
      store.delete(PENDING_INDUCTION_COOKIE)
      return { ok: false, startOver: true, error: 'We could not read your answers.' }
    }
  }

  const payload: InductionData = { ...data, avatarUrl: avatarUrl ?? '' }

  let merged = false
  try {
    if (await callerAlreadyOnboarded()) {
      await mergeInduction(payload)
      merged = true
    } else {
      await withFreeHandle(payload.handle, (handle) => writeInduction({ ...payload, handle }))
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Something went wrong.' }
  }

  store.delete(PENDING_INDUCTION_COOKIE)
  if (caller.user_metadata?.pending_induction === true) await clearPendingInductionFlag()
  // Default landing: a returning member (merged) → the bare feed; a brand-new Founder → the
  // feed with Vera's welcome. A NICHE funnel's destination overrides it, but ONLY when the
  // url (carried as the `?to=` on the completion path) re-validates here as a safe in-app
  // path. Fails closed to the default for a waitlist / absent / unsafe url.
  const fallback = merged ? '/feed' : '/feed?welcome=vera'
  const target = destinationUrl && isSafeInAppPath(destinationUrl) ? destinationUrl : fallback
  return { ok: true, merged, target }
}

// authz-ok: intentionally PUBLIC + anonymous: /join runs signed-out; it returns only a yes/no and is
// throttled per IP (join:email-check), the same exposure the sign-in page already has.
/** SCAN-906: does this address already have an account? /join asks before it mails anything, so an
 *  existing member is pointed at sign-in instead of being sent a link from the signup flow. Throttled
 *  per IP like the sign-in send, since a yes/no on an address is exactly what a list-walker wants. */
export async function joinEmailHasAccount(email: string): Promise<{ exists: boolean }> {
  const address = String(email ?? '').trim().toLowerCase()
  if (!address || address.length > 320 || !address.includes('@')) return { exists: false }
  const { headers } = await import('next/headers')
  const { rateLimitOk } = await import('@/lib/rate-limit')
  const h = await headers()
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown'
  if (!(await rateLimitOk('join:email-check', ip, 30, '10 m', { whenUnconfigured: 'allow' }))) return { exists: false }
  // SCAN-1007: and per mailbox, as sign-in does (signin:email, 4 per 10 minutes), so a walker rotating IPs
  // still gets only a handful of silent answers about any one address.
  if (!(await rateLimitOk('join:email-check:mail', address, 4, '10 m', { whenUnconfigured: 'allow' }))) return { exists: false }
  // SCAN-1013: one indexed lookup through a service_role-only SECURITY DEFINER function, instead of
  // paging auth.admin.listUsers 1,000 rows at a time (up to 50 admin reads per check, growing with
  // the member count). The two throttles above stay in front of it; a lookup error reads as "no".
  const admin = createAdminClient()
  const { data, error } = await admin.rpc('auth_email_exists', { p_email: address })
  if (error) return { exists: false }
  return { exists: data === true }
}
