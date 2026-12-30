// Starter Circles — the Remix lifecycle: adopt a blueprint into a private draft,
// then publish it as a completely original live Circle. Server-only (admin
// client; the action layer enforces authz). Mirrors the create + claim flows
// (app/(main)/admin/actions.ts createCircle).

import { aboutBesideName } from '@/lib/circles/about-line'
import { createHash } from 'node:crypto'
import { ProgramRefusal } from '@/lib/programs/refusal'
import { houseProgramByStarter } from '@/lib/programs/house-programs'
import { createAdminClient } from '@/lib/supabase/admin'
import { slugify } from '@/lib/utils'
import { atLeastRole, type CommunityRole } from '@/lib/core/roles'
import { recordEngagementEvent } from '@/lib/engagement/events'
import { awardZapsForAction } from '@/lib/zaps'
import { assignTraining } from '@/lib/onboarding/training'
import { stampCircleSpaceId } from './store'
import { readCircleChannelIds, writeCircleChannels } from './channel-carriers'
import { CIRCLE_MAX_CHANNELS } from './channels'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getActiveTemplates, getTemplateById, templatesEnabled } from './templates-data'
import { memberWithinLeadershipAllowance, CIRCLE_HOST_CAP_MESSAGE } from '@/lib/pricing/member-leadership'
import type { EntitlementTier } from '@/lib/core/entitlement'
import { CircleCapacityError, circleHostCap, createCircleDraftWithinCap, publishCircleWithinCap, spaceCircleCap } from './capacity'

type Admin = ReturnType<typeof createAdminClient>

async function uniqueCircleSlug(admin: Admin, base: string): Promise<string> {
  let slug = slugify(base) || 'circle'
  const { data } = await admin.from('circles').select('id').eq('slug', slug).maybeSingle()
  if (data) slug = `${slug}-${Math.random().toString(36).slice(2, 5)}`
  return slug
}

/** Pick a starting member_cap from a free-text size label ("5 to 10", "4 to 10
 *  per table"): the largest number stated, clamped to the in-person ceiling. */
function capFromSize(label: string | null): number {
  if (!label) return 12
  const nums = label.match(/\d+/g)
  const max = nums && nums.length ? Math.max(...nums.map(Number)) : 12
  return Math.min(50, Math.max(2, max || 12))
}

interface RemixResult {
  circleId: string
  slug: string
}

interface ProgramDraft {
  spaceId: string
  starterSlug: string
  /** Drafts count toward capacity. A full Space can finish a previous write but cannot insert. */
  resumeOnly?: boolean
}

function draftSlug(prefix: string, parts: string[]) {
  return `${prefix}-${createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 20)}`
}

function programDraftSlug(profileId: string, templateId: string, program: ProgramDraft) {
  return draftSlug(program.starterSlug, [program.spaceId, templateId, profileId])
}

export async function existingProgramDraft(profileId: string, templateId: string, program: ProgramDraft) {
  const { data } = await createAdminClient().from('circles')
    .select('id')
    .eq('slug', programDraftSlug(profileId, templateId, program))
    .eq('host_id', profileId)
    .eq('space_id', program.spaceId)
    .eq('origin_template_id', templateId)
    .eq('status', 'draft')
    .maybeSingle()
  return data
}

/** "Make it yours": clone a Starter Circle blueprint into a private DRAFT the
 *  adopter owns and edits before going live. */
export async function remixTemplate(input: {
  templateId: string
  profileId: string
  /** Academy only. Its governed commit has already authorized the team member and Space. */
  program?: ProgramDraft
  /** Personal Chapter. The action verifies the member and startChapter rechecks the Program. */
  chapter?: { channelId: string; key: string }
}): Promise<RemixResult> {
  const { program, chapter } = input
  if (program && chapter) throw new Error('Choose one draft type.')
  const retryable = Boolean(program || chapter)
  if (program && (!program.spaceId || !houseProgramByStarter(program.starterSlug) || !(await templatesEnabled()))) {
    throw new Error('That Starter Circle is not available.')
  }
  // Re-read at commit. Only global, active gallery Starters qualify. Never use a Space's private
  // Program blueprint, an existing Circle, its people or its content as the source.
  const template = program
    ? (await getActiveTemplates()).find((t) =>
        t.id === input.templateId && t.slug === program.starterSlug && t.isActive && t.ownerSpaceId === null)
    : await getTemplateById(input.templateId)
  if (!template) throw new Error('That Starter Circle is not available.')

  const admin = createAdminClient()
  const spaceId = await stampCircleSpaceId(program?.spaceId)
  if (program && spaceId !== program.spaceId) throw new Error('Space unavailable.')
  // circles.slug is unique. A retry, even a concurrent one, converges on one Space draft. A
  // conflict with a published Circle or a different owner must never reopen it as a draft.
  const slug = program
    ? programDraftSlug(input.profileId, template.id, program)
    : chapter
      ? draftSlug('chapter', [input.profileId, chapter.channelId, chapter.key])
      : await uniqueCircleSlug(admin, template.name)

  // The draft Circle: owned by the adopter, status 'draft' so it is hidden from
  // discovery and visible only to them until they publish. Default to in-person
  // (the recommended format); the Host can switch it in the builder. space_id +
  // status 'draft' are newer than the generated DB types, so cast the payload
  // to reach them (ADR-246), exactly like createCircle.
  const row = {
    name: template.name,
    about: template.oneLiner || template.identity || null,
    type: 'in-person',
    member_cap: capFromSize(template.sizeLabel),
    slug,
    primary_pillar: template.primaryPillar,
    origin_template_id: template.id,
  }
  // A Space's Starter counts against the Space's Circles. When a cap applies, the count and the
  // insert are one locked call (lib/circles/capacity.ts), so two people cannot both take the last
  // place. Its derived slug is the replay key: a retry gets the first draft back.
  let circleId: string | undefined
  let plainInsert = !program?.resumeOnly
  if (program && !program.resumeOnly) {
    const cap = await spaceCircleCap(program.spaceId)
    if (cap !== null) {
      const locked = await createCircleDraftWithinCap(admin, { spaceId: program.spaceId, hostId: input.profileId, cap, circle: row })
      if (locked.status === 'over_cap') throw new CircleCapacityError()
      if (locked.status === 'failed') throw new Error('Could not create this draft.')
      if (locked.status === 'created' || locked.status === 'replayed') circleId = locked.id
      if (locked.status === 'slug_taken') {
        const own = await existingProgramDraft(input.profileId, template.id, program)
        if (!own) throw new Error('Check your Space’s Circles before starting this Program again.')
        circleId = own.id
      }
      // not_installed: the earlier insert below, unchanged.
      plainInsert = locked.status === 'not_installed'
    }
  }
  if (!circleId) {
    const { data: circle, error } = !plainInsert ? { data: null, error: null } : await admin
      .from('circles')
      .insert({
        ...row,
        status: 'draft',
        host_id: input.profileId,
        member_count: 0,
        ...(chapter && { topical_channel_id: chapter.channelId }),
        ...(spaceId ? { space_id: spaceId } : {}),
      } as never)
      .select('id')
      .single()
    circleId = circle?.id
    if (program && (program.resumeOnly || error?.code === '23505')) {
      const own = await existingProgramDraft(input.profileId, template.id, program)
      if (!own) throw new Error('Check your Space’s Circles before starting this Program again.')
      circleId = own.id
    } else if (chapter && error?.code === '23505') {
      const query = admin.from('circles').select('id')
        .eq('slug', slug).eq('host_id', input.profileId).eq('status', 'draft')
        .eq('origin_template_id', template.id).eq('topical_channel_id', chapter.channelId)
      const own = await (spaceId ? query.eq('space_id', spaceId) : query.is('space_id', null)).maybeSingle()
      if (own.error) throw new Error('Could not check your Chapter. Try again.')
      if (!own.data) throw new ProgramRefusal('Check your Chapters before starting another. This draft has changed.')
      circleId = own.data.id
    } else if (error) {
      throw new Error(error.message)
    }
  }
  if (!circleId) throw new Error('Could not create this draft.')

  // The rich content travels into the 1:1 profile. The template's own callouts
  // become edit-mode notes; the standard guidance library is layered in by the
  // editor at render time. circle_profiles is not in the generated types yet.
  // circle_profiles is now in the generated types; the typed client + payload
  // cast (as never, for the jsonb columns) is the sanctioned ADR-246 pattern.
  const profile = {
    circle_id: circleId,
    pillars_inside: template.pillarsInside,
    meetup: template.meetup,
    gathering: template.gathering,
    thread: template.thread,
    format: template.format,
    size_label: template.sizeLabel,
    agreements: template.agreements,
    recommended_journey_pillar: template.recommendedJourneyPillar,
    remix_options: template.remixOptions,
    editor_notes: template.callouts,
  }
  // Repair a partial draft on retry, without overwriting edits or adding anyone but its Host.
  const profiles = admin.from('circle_profiles')
  const saved = retryable
    ? await profiles.upsert(profile as never, { onConflict: 'circle_id', ignoreDuplicates: true })
    : await profiles.insert(profile as never)
  if (retryable && saved.error) throw new Error('Could not save the Starter. Try again to finish this draft.')

  // The adopter is a member of their own draft, as host.
  const membership = await admin
    .from('memberships')
    .upsert(
      { profile_id: input.profileId, circle_id: circleId, status: 'active', volunteer_role: 'host' },
      { onConflict: 'profile_id,circle_id', ignoreDuplicates: retryable },
    )
  if (retryable && membership.error) throw new Error('Could not save your Host role. Try again to finish this draft.')

  // ONE BELONGING RULE (ADR-2041): a Circle runs a Program when the Program is one of its Channels.
  // A Program's Starter is its Channel's template_id, so the draft carries that Channel from the start.
  if (chapter) {
    // The matching primary was set on the new Circle or checked on retry. Never
    // clear and replace this join when another attempt may already have saved it.
    const link = await admin.from('circle_channels').upsert(
      { circle_id: circleId, topical_channel_id: chapter.channelId, position: 1 },
      { onConflict: 'circle_id,topical_channel_id', ignoreDuplicates: true },
    )
    if (link.error) throw new Error('Could not connect this Chapter. Try again to finish this draft.')
  } else {
    await carryProgramChannel(admin, circleId, template.id)
  }

  // Creating a Circle makes you a Host: this opens the Leadership tab (/lead) so
  // they can find and finish the draft.
  await ensureHostOnOwnership(input.profileId)

  return { circleId, slug }
}

/**
 * Put the Program whose Starter this is onto the new Circle as its primary Channel (ADR-2041). A Starter
 * no Program uses changes nothing. A retry is a no-op once the Channel is there. Best effort: a failed
 * write is logged and the draft still opens, and the Host can add the Channel in the builder.
 */
async function carryProgramChannel(client: SupabaseClient, circleId: string, templateId: string): Promise<void> {
  try {
    const { data } = await client
      .from('topical_channels')
      .select('id')
      .eq('template_id', templateId)
      .eq('is_active', true)
      .limit(1)
      .maybeSingle()
    const programId = (data as { id: string } | null)?.id
    if (!programId) return
    const current = (await readCircleChannelIds(client, circleId)) ?? []
    if (current.includes(programId)) return
    await writeCircleChannels(client, circleId, [programId, ...current].slice(0, CIRCLE_MAX_CHANNELS), current)
  } catch (err) {
    console.error('[remixTemplate] could not carry the Program Channel', {
      circleId,
      message: err instanceof Error ? err.message : String(err),
    })
  }
}

/**
 * How many LIVE Circles this member already hosts, excluding the one being published. Fail-safe to 0
 * so a failed count never blocks a publish. Drafts and archived Circles do not count: you may draft
 * as many as you like (mirroring Journeys), and the allowance is about what you are actually running.
 */
async function countLiveHostedCircles(admin: Admin, profileId: string, excludeId: string): Promise<number> {
  try {
    const { count } = await admin
      .from('circles')
      .select('id', { count: 'exact', head: true })
      .eq('host_id', profileId)
      .in('status', ['forming', 'active'])
      .neq('id', excludeId)
    return count ?? 0
  } catch {
    return 0
  }
}

/** Publish a draft as a live, original Circle. Idempotent (a non-draft returns
 *  its slug unchanged). Host-only. Best-effort on rewards + announcement.
 *
 *  FIRST ONE FREE (ADR-908): a free Member hosts the one Circle their membership includes; Crew hosts
 *  unlimited. Enforced HERE, at publish, not at remix, so drafting stays free and a member is never
 *  stopped before they have made the thing. 🔴 Inert until the gates go live. Publishing still makes
 *  the adopter a Host either way: `community_role` is earned, never billing (ADR-207). */
export async function publishCircle(input: { circleId: string; profileId: string }): Promise<{ slug: string }> {
  const admin = createAdminClient()
  const { data: circle } = await admin
    .from('circles')
    .select('id, slug, host_id, status, name, about')
    .eq('id', input.circleId)
    .maybeSingle()
  if (!circle) throw new Error('Circle not found.')
  const c = circle as { id: string; slug: string; host_id: string | null; status: string; name: string; about: string | null }
  if (c.host_id !== input.profileId) throw new Error('Only the Host can publish this Circle.')
  if (c.status !== 'draft') return { slug: c.slug }

  const { data: p } = await admin
    .from('profiles')
    .select('membership_tier')
    .eq('id', input.profileId)
    .maybeSingle()
  const tier = ((p as { membership_tier: string | null } | null)?.membership_tier ?? 'free') as EntitlementTier
  const hosted = await countLiveHostedCircles(admin, input.profileId, input.circleId)
  if (!(await memberWithinLeadershipAllowance('circle_host', tier, hosted))) {
    throw new Error(CIRCLE_HOST_CAP_MESSAGE)
  }

  // The count above is this request's own. When a cap applies, the count that decides and the write
  // are one locked call per Host (lib/circles/capacity.ts), so two drafts published at once cannot
  // both take the last place. A Circle already live from an earlier tap is answered as done.
  const cap = await circleHostCap(tier)
  const locked = cap === null ? { status: 'not_installed' as const } : await publishCircleWithinCap(admin, { circleId: input.circleId, hostId: input.profileId, cap })
  if (locked.status === 'over_cap') throw new Error(CIRCLE_HOST_CAP_MESSAGE)
  if (locked.status === 'not_host') throw new Error('Only the Host can publish this Circle.')
  if (locked.status === 'not_found') throw new Error('Circle not found.')
  if (locked.status === 'failed') throw new Error('Could not publish this Circle. Try again.')
  if (locked.status === 'replayed') return { slug: c.slug }
  if (locked.status === 'not_installed') {
    // No cap to enforce, or the locked function is not applied yet: the earlier write.
    const { error } = await admin.from('circles').update({ status: 'active' } as never).eq('id', input.circleId)
    if (error) throw new Error(error.message)
  }

  await ensureHostOnOwnership(input.profileId)

  // Lifecycle reward (idempotent via the engagement ledger), best-effort.
  try {
    const { recorded } = await recordEngagementEvent({
      idempotencyKey: `circle_start:${c.id}`,
      source: 'web',
      eventType: 'circle.started',
      actorProfileId: input.profileId,
      context: { circleId: c.id, origin: 'starter_circle' },
    })
    if (recorded) await awardZapsForAction(input.profileId, 'circle_start')
  } catch {
    /* rewards must never block publish */
  }

  // Keystone global-to-local conversion goal (GE8-6): a founder seeded a real local room.
  // Tagged with the founder's fuzzed city bucket so the funnel can verify global signups
  // convert to local activity. Best-effort, idempotent on the circle id, never blocks publish.
  try {
    const { getLocalitySeedSignal } = await import('@/lib/keystone/store')
    const { trackLocalActivitySeeded } = await import('@/lib/keystone/instrumentation')
    const { cityKey } = await getLocalitySeedSignal(input.profileId)
    trackLocalActivitySeeded(input.profileId, 'circle', c.id, { cityKey })
  } catch {
    /* instrumentation must never block publish */
  }

  // Announce the new Circle, best-effort (mirrors createCircle).
  try {
    const about = aboutBesideName(c.name, c.about)
    await admin.from('posts').insert({
      author_id: input.profileId,
      body: about ? `Started a new circle: ${c.name}.\n\n${about}` : `Started a new circle: ${c.name}.`,
      scope_id: c.id,
      visibility: 'cluster',
      post_type: 'announcement',
      is_pinned: true,
    })
  } catch {
    /* announcement is best-effort */
  }

  return { slug: c.slug }
}

/**
 * Becoming a Circle Host elevates community_role to 'host' so the Leadership tab
 * (requireLeadFloor, host+) opens. UPWARD-ONLY and capped at 'host': it never
 * touches guide/mentor/staff and can never escalate, so it is safe to run as a
 * system effect of the member's own action — unlike the escalation-guarded
 * operator assignRole (admin/actions.ts). Idempotent; side effects best-effort.
 */
export async function ensureHostOnOwnership(profileId: string): Promise<void> {
  const admin = createAdminClient()
  const { data } = await admin.from('profiles').select('community_role').eq('id', profileId).maybeSingle()
  const role = ((data as { community_role?: string } | null)?.community_role ?? 'member') as CommunityRole
  if (atLeastRole(role, 'host')) return // already host+; never downgrade
  const { error } = await admin.from('profiles').update({ community_role: 'host' }).eq('id', profileId)
  if (error) return
  // Assign the Host training Journey on promotion (ADR-157 §7.1), best-effort.
  assignTraining(profileId, 'host').catch(() => {})
}
