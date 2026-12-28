'use server'

import { aboutBesideName } from '@/lib/circles/about-line'
import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { ok, fail, type ActionResult } from '@/lib/action-result'
import { getCallerProfile, type CommunityRole } from '@/lib/auth'
import type { Database } from '@/lib/database.types'
import { notifyDispatchAudience } from '@/lib/dispatches/fan-out'
import { slugify } from '@/lib/utils'
import { recordEngagementEvent } from '@/lib/engagement/events'
import { awardZapsForAction } from '@/lib/zaps'
import { processGamificationEvent } from '@/lib/achievements'
import { cancelAudit } from '@/lib/events/event-lifecycle'
import { cancelSeries, refundAndNotifyForCancelledEvent, reinstateCancelledEvent } from '@/lib/events/cancellation'
import { asWebRole, isStaff, isJanitor, isJanitorOnly, isGrantableCommunityRole, STAFF_ROLE_HINT } from '@/lib/core/roles'
import { coerceTierZaps } from '@/lib/practices/tiers'
import { stampCircleSpaceId } from '@/lib/circles/store'
import { verifyCrewCompletion } from '@/lib/crew/verify'
import { assignTraining } from '@/lib/onboarding/training'
import { markWalkthroughPending } from '@/lib/walkthroughs/progress'
import { promotionStepsCrossed, ROLE_PROMOTION_SLUG } from '@/lib/walkthroughs/role-promotion'
import { authorizeAction } from '@/lib/admin/guard'
import { getCapabilityOverrides } from '@/lib/permissions'
import { requireStaffAal2 } from '@/lib/auth/mfa'
import { logAdminAction } from '@/lib/admin/audit'
import { CIRCLE_REMOVED_MESSAGE, isCircleRemovedRaise } from '@/lib/circles/removal'
import { circleInviteToken } from '@/lib/circles/join'
import { getStaffMember } from '@/lib/staff'
import { assertCanBroadcastTo } from '@/lib/messaging/broadcast-scope'
import { staffCan, type StaffDomain } from '@/lib/core/staff-roles'
import {
  getCircleCapabilities,
  getHubCapabilities,
  getNexusCapabilities,
  getEventCapabilities,
  getGlobalCapabilities,
} from '@/lib/core/load-capabilities'

// Community-surface mutations accept community host+ OR a staff role with the
// 'community' capability (ADR-127). Sensitive mutations (member/role management)
// deliberately keep the plain community-role gate below.
async function requireCommunityOps() {
  return authorizeAction(await getCallerProfile(), 'host', 'community')
}

// Scope-aware authorization for STRUCTURE/EVENT mutations (P1.2 security fix). A
// plain steward may only mutate a scope they actually manage — `hasScopeCap` comes
// from the per-scope resolver (host of THIS circle, guide/mentor of its parent, etc.,
// see lib/core/capabilities.ts). Platform operators keep global reach: community
// admin+ OR a staff role holding `staffDomain` (write). This closes the cross-scope
// hole (a host of one circle editing another) without removing legitimate operator
// access. Returns the non-null caller, like `authorizeAction`.
async function requireScopedManage<T extends { community_role: CommunityRole; webRole: import('@/lib/core/roles').WebRole }>(
  caller: T | null,
  hasScopeCap: boolean,
  staffDomain: StaffDomain,
): Promise<T> {
  if (!caller) throw new Error('Unauthorized')
  if (hasScopeCap) return caller // manages this specific scope
  // Global staff reach needs the two-step session too (SEC-057); a scope manager is not staff.
  if (isStaff(caller.webRole)) {
    await requireStaffAal2({ mode: 'throw' })
    return caller // platform staff (web_role admin/janitor, ADR-208) — global
  }
  const staff = await getStaffMember().catch(() => null)
  if (staffCan(staff?.role ?? null, staffDomain, 'write', await getCapabilityOverrides())) {
    await requireStaffAal2({ mode: 'throw' })
    return caller // staff operator — global (SEC-058: saved limits hold)
  }
  throw new Error('Unauthorized')
}

// ── Member management ─────────────────────────────────────────────────────────

export async function assignRole(profileId: string, role: CommunityRole) {
  // Role granting is a sensitive, platform-level action — NOT a steward power. The
  // janitor-only /admin/roles UI is not the authority; this server action is a public
  // endpoint and must gate itself (P1.2 — closes a privilege-escalation hole where a
  // host could grant itself janitor by calling the action directly).
  const caller = await getCallerProfile()
  const staff = await getStaffMember().catch(() => null)
  // "Super" = Executive Admin on the STAFF axis (web_role janitor, ADR-208) or a
  // team_members owner — the only granters of the top tiers.
  const isSuper = !!caller && (isJanitor(caller.webRole) || staff?.role === 'owner')
  // Full granters (janitor / owner) OR a staff member with the 'roles' capability (admin).
  // SEC-058: a saved Roles limit at /admin/roles holds here too.
  if (!caller || (!isSuper && !staffCan(staff?.role ?? null, 'roles', 'write', await getCapabilityOverrides()))) {
    throw new Error('Unauthorized')
  }
  await requireStaffAal2({ mode: 'throw' }) // SEC-057
  // 'admin' / 'janitor' on the community ladder open nothing (ADR-208: staff is web_role +
  // team_members). Granting them used to save a dead label that looked like an admin grant
  // (LIVE-3820). Refuse with the way to the real door instead.
  if (!isGrantableCommunityRole(role)) {
    throw new Error(STAFF_ROLE_HINT)
  }
  const admin = createAdminClient()
  // Read the prior role first, so we know which trust rungs this grant CROSSES and can
  // queue the matching role-promotion tour(s). Best-effort: a read miss just means no tour.
  const { data: prior } = await admin
    .from('profiles')
    .select('community_role')
    .eq('id', profileId)
    .maybeSingle()
  const { error } = await admin.from('profiles').update({ community_role: role }).eq('id', profileId)
  if (error) throw new Error(error.message)
  processGamificationEvent({ type: 'role_change', profileId, role }).catch(() => {})
  // Assign the role's training Journey on promotion (ADR-157 §7.1). Best-effort.
  assignTraining(profileId, role).catch(() => {})
  // Queue the role-promotion tour(s) for every rung this grant crossed (P1.8). The member
  // sees the gentle tour card on their next feed visit. Best-effort — never blocks the
  // grant or its audit. No email; pull-based surfacing only.
  for (const step of promotionStepsCrossed(prior?.community_role ?? null, role)) {
    markWalkthroughPending(profileId, ROLE_PROMOTION_SLUG[step]).catch(() => {})
  }
  // Audit the role grant — a crown-jewel platform action (P8). Best-effort.
  await logAdminAction({ actorId: caller.id, action: 'role.assign', targetType: 'profile', targetId: profileId, detail: { role } })
  revalidatePath('/admin')
}

/** Grant or clear the curated Platform moderator web_role (OWN-054). Janitor or
 *  team owner only. Never overwrites admin/janitor. Never a self-grant. */
export async function assignWebRole(profileId: string, role: 'none' | 'moderator') {
  const caller = await getCallerProfile()
  const staff = await getStaffMember().catch(() => null)
  const isSuper = !!caller && (isJanitor(caller.webRole) || staff?.role === 'owner')
  if (!caller || !isSuper) throw new Error('Unauthorized')
  await requireStaffAal2({ mode: 'throw' }) // SEC-057
  if (role !== 'none' && role !== 'moderator') {
    throw new Error('This grant only sets or clears Platform moderator.')
  }
  if (profileId === caller.id) throw new Error('You cannot grant this role to yourself.')
  const admin = createAdminClient()
  const { data: prior } = await admin
    .from('profiles')
    .select('web_role')
    .eq('id', profileId)
    .maybeSingle()
  const stored = (prior as { web_role?: string | null } | null)?.web_role ?? null
  const current = asWebRole(stored)
  if (isStaff(current)) throw new Error('This grant cannot overwrite a staff web_role.')
  // Compare-and-set on the web_role just checked (SEC-073): a staff grant (a Janitor making them Site
  // Admin or Owner) landing between the check and this write must not be overwritten by a moderator flip.
  const write = admin.from('profiles').update({ web_role: role }).eq('id', profileId)
  const { data: changed, error } = await (stored === null ? write.is('web_role', null) : write.eq('web_role', stored)).select('id')
  if (error) throw new Error(error.message)
  if (!changed || changed.length === 0) throw new Error('Their role changed while you were editing it. Refresh and try again.')
  await logAdminAction({
    actorId: caller.id,
    action: 'web_role.assign',
    targetType: 'profile',
    targetId: profileId,
    detail: { role },
  })
  revalidatePath('/admin')
  revalidatePath('/admin/members')
}

// LIVE-3842 (owner 2026-12-14): the account buttons (edit, deactivate, delete) are open to Admin as
// well as the Janitor, but only the Janitor may use them on a Janitor's own account, so an Admin can
// never lock the Janitor out.
async function refuseJanitorTarget(callerWebRole: Parameters<typeof isJanitorOnly>[0], profileId: string): Promise<void> {
  if (isJanitorOnly(callerWebRole)) return
  const { data } = await createAdminClient().from('profiles').select('web_role').eq('id', profileId).maybeSingle()
  if (asWebRole((data as { web_role?: string | null } | null)?.web_role) === 'janitor') {
    throw new Error("Only the Janitor can change the Janitor's account.")
  }
}

export async function deactivateMember(profileId: string) {
  // Deactivating an account is a platform-wide staff action (ADR-127), NOT a steward
  // power: gate on the STAFF axis (janitor) exactly like its siblings reactivate /
  // delete / sendMagicLink. The prior community-`host` gate let a host of a single
  // circle disable ANY account platform-wide via a crafted profileId.
  const caller = await getCallerProfile()
  if (!caller || !isJanitor(caller.webRole)) throw new Error('Unauthorized')
  await requireStaffAal2({ mode: 'throw' }) // SEC-057: the proxy's /admin check is not the only lock
  await refuseJanitorTarget(caller.webRole, profileId)
  const admin = createAdminClient()
  const { error } = await admin.from('profiles').update({ is_active: false }).eq('id', profileId)
  if (error) throw new Error(error.message)
  revalidatePath('/admin')
}

export async function updateMemberProfile(profileId: string, fd: FormData) {
  const caller = await getCallerProfile()
  if (!caller || !isJanitor(caller.webRole)) throw new Error('Unauthorized')
  await requireStaffAal2({ mode: 'throw' }) // SEC-057: the proxy's /admin check is not the only lock
  await refuseJanitorTarget(caller.webRole, profileId)
  const admin = createAdminClient()

  const updates: Database['public']['Tables']['profiles']['Update'] = {}
  const name = (fd.get('display_name') as string)?.trim()
  const handle = (fd.get('handle') as string)?.trim()
  const bio = (fd.get('bio') as string)?.trim()
  const avatarUrl = (fd.get('avatar_url') as string | null)?.trim()
  if (name) updates.display_name = name
  if (handle) updates.handle = handle
  if (bio !== undefined) updates.bio = bio || null
  // Only https URLs; clearing the field clears the avatar. Lets janitors set the
  // system voice's face (Vera has no sign-in to upload her own, ADR-231).
  if (avatarUrl !== undefined && avatarUrl !== null) {
    if (avatarUrl && !/^https:\/\//.test(avatarUrl)) throw new Error('Avatar URL must start with https://')
    updates.avatar_url = avatarUrl || null
  }

  const { error } = await admin.from('profiles').update(updates).eq('id', profileId)
  if (error) throw new Error(error.message)
  revalidatePath('/admin')
  revalidatePath('/admin/members')
  revalidatePath('/people', 'layout')
}

export async function reactivateMember(profileId: string) {
  const caller = await getCallerProfile()
  if (!caller || !isJanitor(caller.webRole)) throw new Error('Unauthorized')
  await requireStaffAal2({ mode: 'throw' }) // SEC-057: the proxy's /admin check is not the only lock
  const admin = createAdminClient()
  const { error } = await admin.from('profiles').update({ is_active: true }).eq('id', profileId)
  if (error) throw new Error(error.message)
  revalidatePath('/admin')
  revalidatePath('/admin/members')
}

export async function sendMagicLink(profileId: string) {
  const caller = await getCallerProfile()
  if (!caller || !isJanitor(caller.webRole)) throw new Error('Unauthorized')
  await requireStaffAal2({ mode: 'throw' }) // SEC-057: the proxy's /admin check is not the only lock

  const admin = createAdminClient()
  const { data: profile } = await admin
    .from('profiles')
    .select('auth_user_id')
    .eq('id', profileId)
    .maybeSingle()
  if (!profile?.auth_user_id) throw new Error('Profile not found')

  const { data: { user } } = await admin.auth.admin.getUserById(profile.auth_user_id)
  if (!user?.email) throw new Error('No email found for this user')

  // SCAN-751: `admin.generateLink` only MINTS a link (impersonate-actions relies on exactly that)
  // and never sends mail, so the "Sign-in link sent" message used to be false. `signInWithOtp` is
  // the same send the /sign-in form makes: Supabase's mailer delivers the magic link to the
  // member. `shouldCreateUser: false` because the account was just looked up and must exist.
  const { error } = await admin.auth.signInWithOtp({
    email: user.email,
    options: {
      shouldCreateUser: false,
      emailRedirectTo: `${process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'}/auth/callback`,
    },
  })
  if (error) throw new Error(error.message)
  // Who sent a sign-in link to whom (team onboarding task L7.5 reads it). The address stays out of the log.
  await logAdminAction({ actorId: caller.id, action: 'member.magic_link.sent', targetType: 'profile', targetId: profileId })
  return { email: user.email }
}

export async function deleteUserAccount(profileId: string) {
  const caller = await getCallerProfile()
  if (!caller || !isJanitor(caller.webRole)) throw new Error('Unauthorized')
  await requireStaffAal2({ mode: 'throw' }) // SEC-057: the proxy's /admin check is not the only lock
  await refuseJanitorTarget(caller.webRole, profileId)

  const admin = createAdminClient()
  const { data: profile } = await admin
    .from('profiles')
    .select('auth_user_id, is_system')
    .eq('id', profileId)
    .maybeSingle()
  if (!profile) throw new Error('Profile not found')
  if (profile.is_system) throw new Error('The system account cannot be deleted.')

  await admin.from('profiles').update({ is_active: false }).eq('id', profileId)

  if (profile.auth_user_id) {
    const { error } = await admin.auth.admin.deleteUser(profile.auth_user_id)
    if (error) throw new Error(error.message)
  } else {
    // No linked auth user (e.g. an imported profile): delete the row directly.
    // FKs to profiles now cascade or set null, so this succeeds.
    const { error } = await admin.from('profiles').delete().eq('id', profileId)
    if (error) throw new Error(error.message)
  }

  revalidatePath('/admin')
  revalidatePath('/admin/members')
}

// ── Circles ───────────────────────────────────────────────────────────────────

export async function createCircle(fd: FormData) {
  const caller = await getCallerProfile()
  if (!caller) throw new Error('You need to be signed in.')

  const topical_channel_id = (fd.get('topical_channel_id') as string) || null

  // Admin-managed circles need community host+ OR a staff role with community ops
  // (ADR-127). Bottom-up circles created from a topical channel (the "I want to
  // start a local crew practicing X" path) stay open to any signed-in member.
  const isBottomUp = !!topical_channel_id
  if (!isBottomUp) {
    await authorizeAction(caller, 'host', 'community')
  }

  const name    = (fd.get('name') as string).trim()
  const about   = (fd.get('about') as string)?.trim() || null
  const type    = ((fd.get('type') as string) || 'in-person') as Database['public']['Enums']['circle_type']
  const cap     = parseInt(fd.get('member_cap') as string) || 12
  const hub_id  = (fd.get('hub_id') as string) || null
  const status  = ((fd.get('status') as string) || 'forming') as Database['public']['Enums']['group_status']
  // A server action is a POST endpoint reachable outside the UI, so a client-supplied
  // host_id on the UNGATED bottom-up path would let anyone forge a circle, membership
  // and "Started a new circle" announcement authored as an arbitrary victim. On that
  // path the host is always the caller; only the gated admin path (host+/community ops)
  // may assign a different host. (topical_channel_id is FK-checked by the DB.)
  const host_id = isBottomUp ? caller.id : ((fd.get('host_id') as string) || caller.id)
  let slug      = slugify(name)

  const admin = createAdminClient()
  // Ensure unique slug
  const { data: existing } = await admin.from('circles').select('id').eq('slug', slug).maybeSingle()
  if (existing) slug = slug + '-' + Math.random().toString(36).slice(2, 5)

  // Stamp the owning Space (defaults to the root space, so this single-tenant flow keeps
  // behaving exactly as today). space_id is newer than the generated DB types — cast the
  // payload to reach the column (ADR-246); omit the field when the root row is missing.
  const spaceId = await stampCircleSpaceId()
  const { data: circle, error } = await admin.from('circles').insert({
    name, about, type, member_cap: cap, hub_id, status, slug,
    host_id, member_count: 0,
    ...(topical_channel_id ? { topical_channel_id } : {}),
    ...(spaceId ? { space_id: spaceId } : {}),
  } as never).select('id').single()
  if (error) throw new Error(error.message)

  // The host is a member of their own circle (so they can post, log practice,
  // and use it fully). member_count is trigger-maintained on membership insert.
  await admin.from('memberships').insert({
    profile_id: host_id,
    circle_id: circle.id,
    status: 'active',
  })

  // Lifecycle reward: starting a circle (once per circle). Routes through the
  // engagement ledger (idempotent); credits live today, will land in the Vault
  // for free users once the entitlement layer ships (ADR-037).
  try {
    const { recorded } = await recordEngagementEvent({
      idempotencyKey: `circle_start:${circle.id}`,
      source: 'web',
      eventType: 'circle.started',
      actorProfileId: host_id,
      context: { circleId: circle.id },
    })
    if (recorded) await awardZapsForAction(host_id, 'circle_start')
  } catch {
    // a reward failure must never block circle creation
  }

  // Announce the new circle to the wider audience (hub members, or the topical
  // channel's followers if the circle has no hub). Cluster visibility resolves
  // that audience at read time; scope_id stays the circle so it also shows on
  // the circle page and in the host's own feed.
  const opening = aboutBesideName(name, about)
  await admin.from('posts').insert({
    author_id:  host_id,
    body:       opening ? `Started a new circle: ${name}.\n\n${opening}` : `Started a new circle: ${name}.`,
    scope_id:   circle.id,
    visibility: 'cluster',
    post_type:  'announcement',
    is_pinned:  true,
  })

  revalidatePath('/admin/circles')
  revalidatePath('/circles')
  revalidatePath('/channels')
  revalidatePath('/feed')
}

export async function updateCircle(id: string, fd: FormData) {
  const caps = await getCircleCapabilities(id)
  const caller = await requireScopedManage(await getCallerProfile(), caps.has('circle.editSettings'), 'community')
  const admin = createAdminClient()
  // Optional fields are only written when present in the form, so a partial form never clears
  // image/location/resonance it didn't show.
  const opt: Record<string, unknown> = {}
  if (fd.has('image_url')) opt.image_url = (fd.get('image_url') as string)?.trim() || null
  if (fd.has('city')) opt.city = (fd.get('city') as string)?.trim() || null
  if (fd.has('neighborhood')) opt.neighborhood = (fd.get('neighborhood') as string)?.trim() || null
  if (fd.has('resonance_public')) opt.resonance_public = fd.get('resonance_public') === 'on'
  if (fd.has('unlisted')) opt.unlisted = fd.get('unlisted') === 'on'

  const { error } = await admin.from('circles').update({
    name:       (fd.get('name') as string).trim(),
    about:      (fd.get('about') as string)?.trim() || null,
    type:       fd.get('type') as Database['public']['Enums']['circle_type'],
    member_cap: parseInt(fd.get('member_cap') as string) || 12,
    hub_id:     (fd.get('hub_id') as string) || null,
    status:     fd.get('status') as Database['public']['Enums']['group_status'],
    host_id:    (fd.get('host_id') as string) || caller.id,
    ...opt,
  }).eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/admin/circles')
  revalidatePath('/circles')
  revalidatePath('/circles/[slug]', 'page')
}

export async function archiveCircle(id: string) {
  const caps = await getCircleCapabilities(id)
  await requireScopedManage(await getCallerProfile(), caps.has('circle.editSettings'), 'community')
  const admin = createAdminClient()
  const { error } = await admin.from('circles').update({ status: 'archived' }).eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/admin/circles')
  revalidatePath('/circles')
}

// Operator curation: stamp (or clear) a circle's featured marker. Gated on the
// platform `admin.access` capability so only operators can hand-pick the circles
// that surface first in discovery. `featured_at` doubles as the ordering key.
export async function setCircleFeaturedAction(id: string, on: boolean): Promise<ActionResult> {
  if (!(await getGlobalCapabilities()).has('admin.access')) return fail('Not allowed')
  const admin = createAdminClient()
  const { error } = await admin
    .from('circles')
    .update({ featured_at: on ? new Date().toISOString() : null })
    .eq('id', id)
  if (error) return fail(error.message)
  revalidatePath('/admin/circles')
  revalidatePath('/circles')
  return ok()
}

// ── Invite links ─────────────────────────────────────────────────────────────

export async function createInviteLink(circleId: string): Promise<ActionResult<{ token: string }>> {
  // Scoped, not the global host rung (SCAN-750): a link is a key into a private or paid
  // circle, so only someone who manages THIS circle (or a platform operator) may mint one.
  const caps = await getCircleCapabilities(circleId)
  const caller = await requireScopedManage(await getCallerProfile(), caps.has('circle.editSettings'), 'community')

  const token = await circleInviteToken(circleId, caller.id)
  if (!token) return fail('Could not create an invite link. Try again in a moment.')

  revalidatePath('/admin/circles')
  return ok({ token })
}

// Public action. No role check, but validates token
export async function joinViaInviteLink(token: string): Promise<ActionResult<{ circleId: string; slug: string | null }>> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return fail('Sign in to join this Circle.')

  const admin = createAdminClient()

  // Fetch and validate link
  const { data: link, error: linkError } = await admin
    .from('invite_links')
    .select('id, circle_id, created_by, max_uses, used_count, expires_at, is_active')
    .eq('token', token)
    .maybeSingle()

  if (linkError) return fail('Could not check that invite. Try again in a moment.')
  if (!link || !link.is_active) return fail('This invite link no longer works. Ask the Host for a new one.')
  if (link.expires_at && new Date(link.expires_at) < new Date()) return fail('This invite link has expired. Ask the Host for a new one.')
  if (link.max_uses > 0 && link.used_count >= link.max_uses) return fail('This invite link has been used up. Ask the Host for a new one.')

  // An archived circle takes no new members, whatever its links say (SCAN-750).
  const { data: circle } = await admin
    .from('circles')
    .select('status, slug')
    .eq('id', link.circle_id)
    .maybeSingle()
  if (!circle || circle.status === 'archived') return fail('This Circle is no longer taking members.')

  // Get caller profile
  const { data: profile } = await admin
    .from('profiles')
    .select('id')
    .eq('auth_user_id', user.id)
    .maybeSingle()
  if (!profile) return fail('Finish setting up your profile first, then open the invite again.')

  // SCAN-744: only an ACTIVE row is "already a member". A pending or inactive row is a dormant
  // seat, and redeeming the link wakes it up (the same reactivation UPDATE joinCircle uses), so
  // the member is not told they belong to a circle they are not in.
  const { data: existing } = await admin
    .from('memberships')
    .select('id, status')
    .eq('circle_id', link.circle_id)
    .eq('profile_id', profile.id)
    .maybeSingle()

  if (existing?.status !== 'active') {
    const joined = existing
      ? await reactivateInviteMembership(admin, existing.id)
      : await insertInviteMembership(admin, link.circle_id, profile.id)
    if (joined === 'full') return fail('This circle is full.')
    // Removed from this Circle: the link still works for everyone else, never for them.
    if (joined === 'removed') return fail(CIRCLE_REMOVED_MESSAGE)
    if (joined === 'already_active') {
      revalidatePath('/circles')
      return ok({ circleId: link.circle_id, slug: circle.slug ?? null })
    }

    // Count the redemption. A compare-and-set on the value we read makes two redemptions landing
    // together count twice instead of once; a lost race re-reads and tries again.
    await bumpInviteLinkUses(admin, link.id, link.used_count)

    // circles.member_count is NOT touched here. trg_memberships_member_count (migration
    // 20270345000500) adds one when a row becomes active, by insert or by status update, so a
    // manual +1 on top of it counted every invite-link join twice and reported the circle full
    // while seats were free. The cap itself is enforced by enforce_circle_member_cap on the same
    // statements; its raise is what the two helpers above map to 'full'.

    // Lifecycle reward: the inviter, when someone they invited actually joins
    // (once per inviter+invitee). Real-world outreach -> zaps. Routes through
    // the ledger; will land in the Vault for free inviters once ADR-037 ships.
    if (link.created_by && link.created_by !== profile.id) {
      try {
        const { recorded } = await recordEngagementEvent({
          idempotencyKey: `invite_accepted:${link.created_by}:${profile.id}`,
          source: 'web',
          eventType: 'invite.accepted',
          actorProfileId: link.created_by,
          context: { circleId: link.circle_id, invitee: profile.id },
        })
        if (recorded) await awardZapsForAction(link.created_by, 'invite_accepted')
      } catch {
        // a reward failure must never block the join
      }
    }
  }

  revalidatePath('/circles')
  revalidatePath('/feed')
  return ok({ circleId: link.circle_id, slug: circle.slug ?? null })
}

/** What an invite-link redemption did to the membership row. */
type InviteJoinOutcome = 'joined' | 'already_active' | 'full' | 'removed'

function isCircleFullRaise(error: { code?: string; message?: string } | null): boolean {
  return error?.code === 'P0001' && (error.message ?? '').includes('circle_full')
}

async function insertInviteMembership(
  admin: ReturnType<typeof createAdminClient>,
  circleId: string,
  profileId: string,
): Promise<InviteJoinOutcome> {
  const { error } = await admin.from('memberships').insert({
    circle_id:  circleId,
    profile_id: profileId,
    status:     'active',
  })
  if (!error) return 'joined'
  if (isCircleFullRaise(error)) return 'full'
  if (isCircleRemovedRaise(error)) return 'removed'
  if (error.code !== '23505') throw new Error(error.message)

  // UNIQUE(profile_id, circle_id): a row landed between our read and this insert. Read it and
  // finish the job rather than refusing a join that could never be retried.
  const { data: row } = await admin
    .from('memberships')
    .select('id, status')
    .eq('circle_id', circleId)
    .eq('profile_id', profileId)
    .maybeSingle()
  if (!row) throw new Error(error.message)
  if (row.status === 'active') return 'already_active'
  return reactivateInviteMembership(admin, row.id)
}

async function reactivateInviteMembership(
  admin: ReturnType<typeof createAdminClient>,
  membershipId: string,
): Promise<InviteJoinOutcome> {
  // enforce_circle_member_cap fires on UPDATE OF status too (20270345000500), so a full circle
  // refuses the wake-up with the same typed raise the insert gets.
  const { error } = await admin
    .from('memberships')
    .update({ status: 'active' })
    .eq('id', membershipId)
  if (!error) return 'joined'
  if (isCircleFullRaise(error)) return 'full'
  if (isCircleRemovedRaise(error)) return 'removed'
  throw new Error(error.message)
}

async function bumpInviteLinkUses(
  admin: ReturnType<typeof createAdminClient>,
  linkId: string,
  seenUsedCount: number,
): Promise<void> {
  let expected = seenUsedCount
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data } = await admin
      .from('invite_links')
      .update({ used_count: expected + 1 })
      .eq('id', linkId)
      .eq('used_count', expected)
      .select('id')
    if (data && data.length > 0) return
    const { data: fresh } = await admin
      .from('invite_links')
      .select('used_count')
      .eq('id', linkId)
      .maybeSingle()
    if (!fresh) return
    expected = fresh.used_count
  }
}

// ── Channels ──────────────────────────────────────────────────────────────────
// These write `topical_channels`, the ONE channel table the member-facing pages read
// (`/channels`, `/channels/[id]`). Until L9-01 (2026-09-05) they wrote the retired `channels`
// table (0 rows in production), so hiding or renaming from /admin/channels changed nothing a
// member could see. "Hidden" is `is_active = false`, the same flag the Channel page checks
// before rendering (an inactive channel 404s) and the directory filters on. Both the id and the
// slug paths are revalidated, since a channel page resolves under either handle.

export async function archiveChannel(id: string) {
  await requireCommunityOps()
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('topical_channels')
    .update({ is_active: false })
    .eq('id', id)
    .select('slug')
    .maybeSingle()
  if (error) throw new Error(error.message)
  revalidateTopicalChannel(id, data?.slug)
}

/** Edit a channel's name + description (visibility is handled by archive/unarchive). */
export async function updateChannel(id: string, fd: FormData) {
  await requireCommunityOps()
  const name = ((fd.get('name') as string) ?? '').trim()
  if (!name) throw new Error('Name is required')
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('topical_channels')
    .update({ name, description: ((fd.get('description') as string) ?? '').trim() || null })
    .eq('id', id)
    .select('slug')
    .maybeSingle()
  if (error) throw new Error(error.message)
  revalidateTopicalChannel(id, data?.slug)
}

/** Restore a hidden channel to discovery. */
export async function unarchiveChannel(id: string) {
  await requireCommunityOps()
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('topical_channels')
    .update({ is_active: true })
    .eq('id', id)
    .select('slug')
    .maybeSingle()
  if (error) throw new Error(error.message)
  revalidateTopicalChannel(id, data?.slug)
}

function revalidateTopicalChannel(id: string, slug?: string | null) {
  revalidatePath('/admin/channels')
  revalidatePath('/channels')
  revalidatePath(`/channels/${id}`)
  if (slug) revalidatePath(`/channels/${slug}`)
}

// ── Hubs ──────────────────────────────────────────────────────────────────────

export async function createHub(fd: FormData) {
  const caller = await authorizeAction(await getCallerProfile(), 'guide', 'structure')

  const name     = (fd.get('name') as string).trim()
  const nexus_id = (fd.get('nexus_id') as string) || null
  const status   = ((fd.get('status') as string) || 'forming') as Database['public']['Enums']['group_status']
  const guide_id = (fd.get('guide_id') as string) || caller.id
  let slug       = slugify(name)

  const admin = createAdminClient()
  const { data: existing } = await admin.from('hubs').select('id').eq('slug', slug).maybeSingle()
  if (existing) slug = slug + '-' + Math.random().toString(36).slice(2, 5)

  const { error } = await admin.from('hubs').insert({ name, slug, nexus_id, status, guide_id })
  if (error) throw new Error(error.message)
  revalidatePath('/admin/hubs')
}

export async function updateHub(id: string, fd: FormData) {
  const caps = await getHubCapabilities(id)
  const caller = await requireScopedManage(await getCallerProfile(), caps.has('hub.manage'), 'structure')
  const admin = createAdminClient()
  const { error } = await admin.from('hubs').update({
    name:     (fd.get('name') as string).trim(),
    nexus_id: (fd.get('nexus_id') as string) || null,
    status:   fd.get('status') as Database['public']['Enums']['group_status'],
    guide_id: (fd.get('guide_id') as string) || caller.id,
  }).eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/admin/hubs')
}

// ── Nexuses ───────────────────────────────────────────────────────────────────

export async function createNexus(fd: FormData) {
  const caller = await authorizeAction(await getCallerProfile(), 'mentor', 'structure')

  const name       = (fd.get('name') as string).trim()
  const cap        = parseInt(fd.get('member_cap') as string) || 100
  const status     = ((fd.get('status') as string) || 'forming') as Database['public']['Enums']['group_status']
  const mentor_id  = (fd.get('mentor_id') as string) || caller.id
  const outpost_id = (fd.get('outpost_id') as string) || null
  if (!outpost_id) throw new Error('An outpost is required.')
  let slug         = slugify(name)

  const admin = createAdminClient()
  const { data: existing } = await admin.from('nexuses').select('id').eq('slug', slug).maybeSingle()
  if (existing) slug = slug + '-' + Math.random().toString(36).slice(2, 5)

  const { error } = await admin.from('nexuses').insert({ name, slug, member_cap: cap, status, mentor_id, outpost_id })
  if (error) throw new Error(error.message)
  revalidatePath('/admin/nexuses')
}

export async function updateNexus(id: string, fd: FormData) {
  const caps = await getNexusCapabilities(id)
  const caller = await requireScopedManage(await getCallerProfile(), caps.has('nexus.manage'), 'structure')
  const admin = createAdminClient()
  const { error } = await admin.from('nexuses').update({
    name:       (fd.get('name') as string).trim(),
    member_cap: parseInt(fd.get('member_cap') as string) || 100,
    status:     fd.get('status') as Database['public']['Enums']['group_status'],
    mentor_id:  (fd.get('mentor_id') as string) || caller.id,
  }).eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/admin/nexuses')
}

// ── Crew tasks ────────────────────────────────────────────────────────────────

// The GLOBAL Zap catalogue (crew_tasks with circle_id null) prices every member's Zaps, so it is a
// platform operator's to edit, not any host's (SCAN-753): a host could mint Zaps by adding a
// repeatable top-tier task and logging it. Hosts keep their circle-scoped tasks, which go through
// circle.assignTask in app/(main)/crew/circle-task-actions.ts. `hasScopeCap` is false because a
// global row has no scope anyone can hold; staff web_role or the community staff domain remain.
async function requireCatalogueEditor() {
  return requireScopedManage(await getCallerProfile(), false, 'community')
}

export async function createCrewTask(fd: FormData) {
  await requireCatalogueEditor()
  const admin = createAdminClient()
  const { error } = await admin.from('crew_tasks').insert({
    name:                  (fd.get('name') as string).trim(),
    task_type:             fd.get('task_type') as string,
    zaps_value:            coerceTierZaps(parseInt(fd.get('zaps_value') as string, 10)),
    is_repeatable:         fd.get('is_repeatable') === 'true',
    requires_verification: fd.get('requires_verification') === 'true',
  })
  if (error) throw new Error(error.message)
  revalidatePath('/admin/crew-tasks')
  revalidatePath('/crew')
}

export async function updateCrewTask(id: string, fd: FormData) {
  await requireCatalogueEditor()
  const admin = createAdminClient()
  const { error } = await admin.from('crew_tasks').update({
    name:                  (fd.get('name') as string).trim(),
    task_type:             fd.get('task_type') as string,
    zaps_value:            coerceTierZaps(parseInt(fd.get('zaps_value') as string, 10)),
    is_repeatable:         fd.get('is_repeatable') === 'true',
    requires_verification: fd.get('requires_verification') === 'true',
  }).eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/admin/crew-tasks')
  revalidatePath('/crew')
}

export async function deleteCrewTask(id: string) {
  await requireCatalogueEditor()
  const admin = createAdminClient()
  const { error } = await admin.from('crew_tasks').delete().eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/admin/crew-tasks')
  revalidatePath('/crew')
}

// ── Dispatches ───────────────────────────────────────────────────────────────

type DispatchScope = 'circle' | 'hub' | 'nexus'

function makeExcerpt(body: string, maxLen = 200): string {
  // Strip markdown syntax for the plain-text excerpt
  const plain = body
    .replace(/#{1,6}\s+/g, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/\[(.+?)\]\(.+?\)/g, '$1')
    .replace(/`(.+?)`/g, '$1')
    .replace(/\n+/g, ' ')
    .trim()
  return plain.length <= maxLen ? plain : plain.slice(0, maxLen).trimEnd() + '…'
}

// A Dispatch is its author's (SCAN-749). The global host rung alone let any circle host edit,
// retarget, publish or delete any other host's broadcast, so every mutation below first loads the
// row and admits only its author or a platform operator (web_role staff, or a staff role holding
// community write), the same reach requireScopedManage grants. `operator` says which path admitted
// the caller, so the edit path knows whether to re-run the association guard on a new audience.
async function requireDispatchOwner(id: string) {
  const caller = await requireCommunityOps()
  const admin = createAdminClient()
  const { data: dispatch } = await admin
    .from('dispatches')
    .select('id, author_id, status, published_at')
    .eq('id', id)
    .maybeSingle()
  if (!dispatch) throw new Error('Dispatch not found')
  const isAuthor = dispatch.author_id === caller.id
  // Both reaches are read unconditionally so the authz scan sees the gate on every path.
  const staff = await getStaffMember().catch(() => null)
  const operator = isStaff(caller.webRole) || staffCan(staff?.role ?? null, 'community', 'write')
  if (!isAuthor && !operator) throw new Error('Unauthorized')
  return { caller, dispatch, operator }
}

export async function updateDispatch(id: string, fd: FormData) {
  const { caller, operator } = await requireDispatchOwner(id)

  const audience_scope = fd.get('audience_scope') as DispatchScope
  const audience_id    = ((fd.get('audience_id') as string) ?? '').trim()
  // The new audience obeys the same association guard the create path enforces: a host may
  // only retarget to a circle, hub or region they lead (a staff operator keeps global reach).
  if (!operator) await assertCanBroadcastTo(caller, audience_scope, audience_id)

  const body           = (fd.get('body') as string).trim()
  const excerpt        = makeExcerpt(body)
  const dispatch_type  = (fd.get('dispatch_type') as string) || 'post'
  const linked_task_id = (fd.get('linked_task_id') as string) || null
  const scheduled_raw  = fd.get('scheduled_for') as string | null
  const scheduled_for  = scheduled_raw ? new Date(scheduled_raw).toISOString() : null
  const pollOptionsRaw = fd.get('poll_options') as string | null

  const admin = createAdminClient()
  const { error } = await admin.from('dispatches').update({
    title:          (fd.get('title') as string).trim(),
    body,
    excerpt,
    dispatch_type,
    audience_scope,
    audience_id:    audience_id || null,
    linked_task_id,
    scheduled_for,
    updated_at:     new Date().toISOString(),
  }).eq('id', id)
  if (error) throw new Error(error.message)

  // Replace poll options on update
  if (dispatch_type === 'poll' && pollOptionsRaw) {
    // 2026-09-05 (scan2 L5-18): a malformed field used to surface as a raw SyntaxError. The
    // operator gets a plain sentence instead, and a non-array payload is treated the same way.
    let options: string[]
    try {
      const parsed: unknown = JSON.parse(pollOptionsRaw)
      if (!Array.isArray(parsed) || !parsed.every((o) => typeof o === 'string')) throw new Error('shape')
      options = parsed
    } catch {
      throw new Error('Poll options could not be read. Check the list and try again.')
    }
    const validOptions = options.map(s => s.trim()).filter(Boolean)
    if (validOptions.length >= 2) {
      await admin.from('dispatch_poll_options').delete().eq('dispatch_id', id)
      await admin.from('dispatch_poll_options').insert(
        validOptions.map((label, position) => ({ dispatch_id: id, label, position }))
      )
    }
  }

  revalidatePath('/admin/dispatches')
  revalidatePath('/nearby')
  revalidatePath(`/nearby/${id}`)
}

export async function publishDispatch(id: string) {
  const { dispatch: before } = await requireDispatchOwner(id)

  const admin = createAdminClient()
  // Only a draft flips, and the first publish stamp is kept, so unpublish then publish does not
  // re-send the blast (SCAN-749). A row comes back only when this call did the flip.
  const { data: flipped, error } = await admin.from('dispatches').update({
    status:       'published',
    published_at: before.published_at ?? new Date().toISOString(),
    updated_at:   new Date().toISOString(),
  }).eq('id', id).neq('status', 'published').select('id')
  if (error) throw new Error(error.message)

  revalidatePath('/admin/dispatches')
  revalidatePath('/nearby')
  revalidatePath(`/nearby/${id}`)
  revalidatePath('/feed')

  // The fan-out runs once per Dispatch: on the publish that first stamped it (SCAN-749).
  if (!flipped?.length || before.published_at) return

  // The fan-out runs AFTER the response through after(), so the function stays alive for it
  // (SCAN-756). It used to be a detached promise that a frozen function cut off mid audience.
  // Never blocks publish: notifyDispatchAudience logs and returns on failure.
  after(() => notifyDispatchAudience(admin, id))
}

export async function unpublishDispatch(id: string) {
  await requireDispatchOwner(id)

  const admin = createAdminClient()
  const { error } = await admin
    .from('dispatches')
    .update({ status: 'draft', updated_at: new Date().toISOString() })
    .eq('id', id)
  if (error) throw new Error(error.message)

  revalidatePath('/admin/dispatches')
  revalidatePath('/nearby')
  revalidatePath(`/nearby/${id}`)
  revalidatePath('/feed')
}

export async function deleteDispatch(id: string) {
  await requireDispatchOwner(id)

  const admin = createAdminClient()
  const { error } = await admin.from('dispatches').delete().eq('id', id)
  if (error) throw new Error(error.message)

  revalidatePath('/admin/dispatches')
  revalidatePath('/nearby')
  revalidatePath('/feed')
}

// ── Events ────────────────────────────────────────────────────────────────────

export async function toggleCancelEvent(id: string, cancel: boolean) {
  const caps = await getEventCapabilities(id)
  const caller = await getCallerProfile()
  await requireScopedManage(caller, caps.has('event.editSettings'), 'community')
  const admin = createAdminClient()
  if (cancel) {
    // Guarded live → cancelled transition + the refund/notify fan-out, mirroring cancelEvent
    // (events/actions.ts). This path used to flip the flag bare — no refunds, no attendee or
    // guest notice — and left the flag true so the refunding path could never fire later.
    const { data: flipped, error } = await admin
      .from('events')
      .update(cancelAudit(caller?.id ?? null, null))
      .eq('id', id)
      .eq('is_cancelled', false)
      .select('id')
    if (error) throw new Error(error.message)
    if ((flipped ?? []).length > 0) {
      await refundAndNotifyForCancelledEvent(id)
    }
  } else {
    const { error } = await reinstateCancelledEvent(id)
    if (error) throw new Error(error)
  }
  revalidatePath('/admin/events')
  revalidatePath('/events')
  revalidatePath('/feed')
}

/** Cancel every remaining date of this event's series from the scoped console (LIVE-206). Same
 *  seam as cancelEventSeriesAsEditor (admin/events/actions.ts) and the host's cancelEventSeries;
 *  this console's gate is `requireScopedManage` on `event.editSettings`, asked once for the date
 *  the operator clicked and then once per occurrence, because a scope's manage right can differ
 *  across the dates of one series. Returns the same buckets the other consoles report. */
export async function cancelEventSeriesScoped(id: string): Promise<{
  cancelled: number
  alreadyCancelled: number
  skipped: number
  failed: number
  needsAttention: number
  truncated: boolean
}> {
  const caller = await getCallerProfile()
  const mayCancel = async (eventId: string): Promise<boolean> => {
    const caps = await getEventCapabilities(eventId)
    await requireScopedManage(caller, caps.has('event.editSettings'), 'community')
    return true
  }
  await mayCancel(id)
  const result = await cancelSeries({
    eventId: id,
    actorProfileId: caller?.id ?? null,
    canCancel: async (occurrenceId) => {
      if (occurrenceId === id) return true
      try {
        return await mayCancel(occurrenceId)
      } catch {
        return false
      }
    },
  })
  revalidatePath('/admin/events')
  revalidatePath('/events')
  revalidatePath('/feed')
  revalidatePath('/spaces', 'layout')
  revalidatePath('/circles', 'layout')
  return {
    cancelled: result.cancelled.length,
    alreadyCancelled: result.alreadyCancelled.length,
    skipped: result.unauthorized.length,
    failed: result.failed.length,
    needsAttention: result.fanoutFailed.length,
    truncated: result.truncated,
  }
}

// ── Crew task verification ────────────────────────────────────────────────────

/** The scope of a HELD crew completion (SCAN-753): the member who logged it and whether the caller
 *  manages a circle it belongs to. That is the task's own circle for a circle-scoped task, or, for
 *  a global-catalogue task, any circle the member is active in. Throws when the completion is gone. */
async function loadCompletionScope(
  completionId: string,
): Promise<{ profile_id: string; hasScopeCap: boolean; requiresVerification: boolean }> {
  // Untyped handle: crew_tasks.circle_id is not in the generated types yet (see lib/crew/circle-tasks.ts).
  const admin: SupabaseClient = createAdminClient()
  const { data: completion, error } = await admin
    .from('crew_completions')
    .select('id, profile_id, task_id, task:crew_tasks!task_id ( circle_id, requires_verification )')
    .eq('id', completionId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  const row = completion as {
    id: string
    profile_id: string
    task: { circle_id: string | null; requires_verification?: boolean | null } | null
  } | null
  if (!row) throw new Error('That completion is gone.')

  const circleIds: string[] = []
  if (row.task?.circle_id) {
    circleIds.push(row.task.circle_id)
  } else {
    const { data: rows } = await admin
      .from('memberships')
      .select('circle_id')
      .eq('profile_id', row.profile_id)
      .eq('status', 'active')
      .limit(25)
    for (const m of (rows ?? []) as { circle_id: string | null }[]) if (m.circle_id) circleIds.push(m.circle_id)
  }
  let hasScopeCap = false
  for (const circleId of circleIds) {
    if ((await getCircleCapabilities(circleId)).has('circle.assignTask')) { hasScopeCap = true; break }
  }
  return { profile_id: row.profile_id, hasScopeCap, requiresVerification: row.task?.requires_verification === true }
}

export async function approveVerification(completionId: string) {
  // SCAN-753: requireCommunityOps was a global host-or-above floor that knew nothing about whose
  // completion this is, so any host could release their own held Zaps or anyone's in any circle.
  // The caller must not be the member and must manage the completion's circle; platform staff keep
  // global reach through requireScopedManage. Every check runs before anything is written.
  const caller = await getCallerProfile()
  if (!caller) throw new Error('Unauthorized')
  const { profile_id, hasScopeCap } = await loadCompletionScope(completionId)
  if (profile_id === caller.id) throw new Error('You cannot verify your own completion.')
  await requireScopedManage(caller, hasScopeCap, 'community')
  // Verification-gated Zaps (leader grant): stamping verified_at releases the held Zaps via
  // trg_after_crew_completion_verified, which writes the ledger row once. Idempotent — re-approving
  // an already-verified completion is a safe no-op (the helper only touches still-held rows).
  await verifyCrewCompletion(completionId, 'leader', caller.id)
  revalidatePath('/admin/crew-tasks')
}

export async function rejectVerification(completionId: string) {
  // Same gate as approveVerification (SCAN-753): not your own, and only inside a circle you manage.
  const caller = await getCallerProfile()
  if (!caller) throw new Error('Unauthorized')
  const { profile_id, hasScopeCap, requiresVerification } = await loadCompletionScope(completionId)
  if (profile_id === caller.id) throw new Error('You cannot reject your own completion.')
  await requireScopedManage(caller, hasScopeCap, 'community')
  // SEC-072: only a completion that is WAITING for review can be rejected. A task that needs no
  // verification never holds its completion (its Zaps were credited at once) and its verified_at stays
  // null, so the held filter below alone would let a reviewer delete a credited completion and leave
  // its ledger row behind. Refused before any write.
  if (!requiresVerification) throw new Error('This task does not need checking, so there is nothing to reject.')
  const admin = createAdminClient()
  // Only a still-HELD completion (verified_at null) may be rejected. verified_by is not the held
  // marker: the auto-methods (timer / location / code) stamp verified_at alone, so keying on
  // verified_by would let a credited completion be deleted while its ledger row stays (SCAN-752).
  const { data: removed, error } = await admin
    .from('crew_completions')
    .delete()
    .eq('id', completionId)
    .is('verified_at', null)
    .select('id')
  if (error) throw new Error(error.message)
  // Approved by someone else between the read and this delete: say so instead of a silent no-op.
  if (!removed || removed.length === 0) throw new Error('This completion was already checked, so it was not rejected.')
  revalidatePath('/admin/crew-tasks')
}
