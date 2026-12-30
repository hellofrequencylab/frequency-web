// SPACE INVITES — invite a teammate to a Space by email (ENTITY-SPACES-SYSTEM §3.2, the team layer).
//
// Today only the Space OWNER is auto-seated (spaces.owner_profile_id) and there is no way to add a
// second person. This module is the missing seam: a Space OWNER (or admin) creates a PENDING invite
// for an email at a role; the invitee accepts via a tokened link (/spaces/invite/<token>), which
// seats them and consumes the link together in accept_space_team_invite.
//
// SHAPE (mirrors lib/spaces/memberships.ts): the PURE helpers (email/role validation, token
// generation, expiry) have no Supabase/Next imports, so they are fully unit-testable
// (lib/spaces/invites.test.ts). The IO (the admin-client reads/writes through an untyped cast, the
// table is not in the generated DB types yet, ADR-246) and the ACTION IMPLEMENTATIONS are below them.
// This module has NO 'use server' directive (so it can ALSO export the pure helpers + types the test
// and the server-component reads need). The thin 'use server' wrappers the CLIENT components call
// live in lib/spaces/invites-actions.ts.
//
// AUTHORITY: createInvite / listInvites / revokeInvite are gated on canManageMembers (owner / admin,
// see lib/spaces/entitlements.ts). acceptInvite is for the AUTHENTICATED invitee. The server is the
// authority for every gate (P5): reads fail-safe (empty / null), writes fail-closed on a permission
// miss. EMAIL DELIVERY: createInvite now enqueues the shared invite email (lib/email.ts
// sendInviteEmail) with the accept link, best-effort so a mail hiccup never fails invite creation.
// It STILL returns the link/token too, so the owner can also copy + share it by hand.

import { createAdminClient } from '@/lib/supabase/admin'
import { sendInviteEmail } from '@/lib/email'
import { getMyProfileId, getCachedUser } from '@/lib/auth'
import { rateLimitOk } from '@/lib/rate-limit'
import { getSpaceById } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { syncSpaceTeamRooms, readSpaceMembershipFresh, isSpaceRole, listSpaceMembers, spaceRoleRank, type SpaceMembership, type SpaceRole } from '@/lib/spaces/membership'
import { checkSeatForOperatorInvite, operatorRoleConsumesSeat } from '@/lib/spaces/seats'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import {
  inviteAcceptUrl,
  type InviteStatus,
  type SpaceInvite,
  type CreatedInvite,
  type TeamCandidate,
} from '@/lib/spaces/invites-shared'

// Re-export the client-safe surface so existing server + test imports from '@/lib/spaces/invites'
// keep resolving. The lifecycle type, the row + result shapes, and the pure accept-link helper now
// live in invites-shared.ts (no server imports) so a CLIENT component can import them without
// pulling this module's server-only IO graph into the browser bundle.
export { inviteAcceptUrl } from '@/lib/spaces/invites-shared'
export type {
  InviteStatus,
  SpaceInvite,
  CreatedInvite,
  TeamCandidate,
} from '@/lib/spaces/invites-shared'

// ── Types ─────────────────────────────────────────────────────────────────────────────────────
// InviteStatus / SpaceInvite / CreatedInvite live in invites-shared.ts (client-safe) and are
// imported + re-exported above, so server-side and test imports from this module are unchanged.

const INVITE_STATUSES: readonly InviteStatus[] = ['pending', 'accepted', 'revoked'] as const

// ── PURE: validation + token + link (no IO, fully testable) ─────────────────────────────────────

/** A string is a known InviteStatus (fail-closed for unknowns / future enum values). */
export function isInviteStatus(v: unknown): v is InviteStatus {
  return typeof v === 'string' && (INVITE_STATUSES as readonly string[]).includes(v)
}

/** Normalize a raw email to its canonical comparison form (trimmed + lower-cased), or null if it is
 *  not a plausible email. Deliberately permissive (one @, a dot in the domain, no spaces) — the goal
 *  is to reject obvious junk, not to RFC-validate; the real check is whether it matches a profile on
 *  accept. Pure + fail-closed. */
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const email = raw.trim().toLowerCase()
  if (!email || email.length > 254) return null
  // One @, non-empty local part, a dotted domain, and no whitespace anywhere.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null
  return email
}

/** Coerce a raw role to a valid SpaceRole, defaulting to 'editor' (the common "add a teammate"
 *  case). Pure; mirrors the table default. */
export function normalizeInviteRole(raw: unknown): SpaceRole {
  return isSpaceRole(raw) ? raw : 'editor'
}

/** The role a person holds after accepting an invite. An invite only ever RAISES a role: someone
 *  already active on the team at a higher rung keeps it (owner 2026-12-01: new teammates join as
 *  Editor and whoever invites them can raise the role; nobody is demoted by an invite). A suspended
 *  or absent member takes the invite's role. Pure. */
export function acceptedInviteRole(
  existing: Pick<SpaceMembership, 'role' | 'status'> | null | undefined,
  inviteRole: SpaceRole,
): SpaceRole {
  if (existing?.status === 'active' && spaceRoleRank(existing.role) > spaceRoleRank(inviteRole)) return existing.role
  return inviteRole
}

/** Generate a single-use, unguessable invite token. crypto where available (a v4 UUID with the
 *  dashes stripped, doubled for length), with a non-crypto fallback so the helper never throws.
 *  Pure (no IO). */
export function generateInviteToken(): string {
  try {
    return (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '')
  } catch {
    // Fallback: still high-entropy enough for a short-lived, single-use, server-checked link.
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random()
      .toString(36)
      .slice(2)}`
  }
}

/** Whether an ISO timestamp is in the past relative to `now` (default: real now). Pure + fail-safe:
 *  an unparseable value reads as EXPIRED (fail-closed — a bad timestamp never grants access). */
export function isExpired(expiresAt: string | null | undefined, now: number = Date.now()): boolean {
  if (!expiresAt) return true
  const t = Date.parse(expiresAt)
  if (!Number.isFinite(t)) return true
  return t <= now
}

// ── IO: the untyped admin-client seam (table not in generated types yet, ADR-246) ──────────────

type InviteRow = {
  id: string
  space_id: string
  email: string
  role: string
  token: string
  status: string
  invited_by: string | null
  expires_at: string
  created_at: string
  invited_profile_id?: string | null
  invitee?: { display_name: string | null; handle: string | null } | null
}

const INVITEE = 'invited_profile_id, invitee:profiles!space_invites_invited_profile_id_fkey(display_name, handle)' as const
const INVITE_COLS = `id, space_id, email, role, token, status, invited_by, expires_at, created_at, ${INVITEE}` as const

/** Who the invite is for, as the inviter may see it. Somebody picked by handle is named, never addressed. */
function shownInvitee(r: Pick<InviteRow, 'email' | 'invited_profile_id' | 'invitee'>): Pick<SpaceInvite, 'email' | 'invitee'> {
  if (!r.invited_profile_id) return { email: r.email, invitee: null }
  return { email: null, invitee: { name: r.invitee?.display_name ?? null, handle: r.invitee?.handle ?? null } }
}

function invitesTable() {
  return createAdminClient().from('space_invites')
}

/** The waiting team invite this person was sent, by its id. The link IS the invite, so only the person it
 *  names is ever given it. `profileId` is the signed-in reader (lib/spaces/notice-href.ts). */
export async function ownInviteHref(inviteId: string, profileId: string): Promise<string | null> {
  const { data } = await invitesTable().select('token')
    .eq('id', inviteId).eq('invited_profile_id', profileId).eq('status', 'pending').maybeSingle()
  return data?.token ? `/spaces/invite/${encodeURIComponent(data.token)}` : null
}

// A deleted seat cannot block acceptance, so withdraw outstanding links first.
export async function withdrawRosterInvites(spaceId: string, profileId: string): Promise<boolean> {
  try {
    const caller = await getMyProfileId()
    if (!caller || !profileId || !spaceId) return false
    const space = await getSpaceById(spaceId)
    if (space?.status !== 'active' || space.id !== spaceId || space.ownerProfileId === profileId) return false
    const caps = await getSpaceCapabilities(space, caller, { freshMembership: true })
    if (!caps.canManageMembers) return false
    const { profileAccountEmail } = await import('@/lib/profiles/account-email')
    const address = (await profileAccountEmail(profileId))?.trim().toLowerCase()
    if (!address) return false
    const { error } = await invitesTable()
      .update({ status: 'revoked' })
      .eq('space_id', spaceId).eq('status', 'pending').eq('email', address)
    return !error
  } catch {
    return false
  }
}

/** Map a raw row to a typed SpaceInvite, fail-closed: an unknown role/status drops the row (returns
 *  null) so a future enum value the build doesn't know never resolves. */
function mapInvite(r: InviteRow): SpaceInvite | null {
  if (!isSpaceRole(r.role) || !isInviteStatus(r.status)) return null
  return {
    id: r.id,
    spaceId: r.space_id,
    ...shownInvitee(r),
    role: r.role,
    token: r.token,
    status: r.status,
    invitedBy: r.invited_by,
    expiresAt: r.expires_at,
    createdAt: r.created_at,
  }
}

// ── PUBLIC SERVER ACTIONS (all gated / validated server-side) ──────────────────────────────────

/**
 * Create (or refresh) a PENDING invite for an email at a role. Gated on canManageMembers (owner /
 * admin). Validates the email + role, generates a fresh token, then REFRESHES the live invite for the
 * email if one exists (new token + role + expiry) or inserts a new one, so re-inviting the same email
 * never piles up. CHECK-THEN-WRITE in app code (an expression partial index is not a usable PostgREST
 * upsert target, the codebase convention for the booking/membership partial indexes); the partial
 * unique index (space_id, lower(email)) WHERE status='pending' is the race backstop. Enqueues the
 * invite email with the accept link (best-effort — a mail hiccup never fails invite creation) and
 * returns the invite + the ready-to-share accept link so the owner can also share it by hand.
 * Fail-closed on permission.
 */
export async function createInvite(
  spaceId: string,
  email: string,
  role: SpaceRole,
  /** Set only by inviteByProfile. The browser-facing wrapper does not accept it. */
  invitedProfileId: string | null = null,
): Promise<ActionResult<CreatedInvite>> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to invite a teammate.')

  const normalizedEmail = normalizeEmail(email)
  if (!normalizedEmail) return fail('Enter a valid email address.')
  const cleanRole = normalizeInviteRole(role)

  const space = await getSpaceById(spaceId)
  if (!space || space.status !== 'active') return fail('Space not found.')

  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  if (!caps.canManageMembers)
    return fail('You do not have permission to invite teammates to this space.')

  // SCAN-693: the same daily budget as the Circle invite, because both share sendInviteEmail and
  // the transactional lane; a team is a handful of people, not a mailing list.
  if (!(await rateLimitOk('space:invite-email', profileId, 20, '1 d'))) {
    return fail('You have sent today’s invites. Try again tomorrow.')
  }

  // SEAT-LIMIT ENFORCEMENT (Phase D, ADR-465). Inviting an operator-role member (editor / moderator /
  // admin) beyond the licensed allowance is blocked with a clean "add a seat" failure. GATED on
  // billingLive() inside checkSeatForOperatorInvite, so while billing is OFF this never blocks
  // (grant-all preserved); a viewer ("Member") invite never consumes a seat, so it always passes.
  // Re-checked again at acceptInvite (the moment the seat is actually taken), since invites can sit
  // pending and a seat could fill in the meantime. Never trust the client; this is the server gate.
  const seatCheck = await checkSeatForOperatorInvite(spaceId, cleanRole)
  if (!seatCheck.allowed) return fail(seatCheck.reason ?? 'This space has no operator seats left. Add a seat to invite another teammate.')

  const token = generateInviteToken()
  // Refresh the 14-day window on every (re-)invite so a refreshed link is freshly live.
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString()

  // The email greeting bits, resolved once for both the refresh + insert branches. The
  // inviter's display name is best-effort (falls back to a plain noun); the context is the
  // Space's brand/name, matching what the members UI shows.
  let inviterName = 'A teammate'
  try {
    const { data: inviter } = await createAdminClient()
      .from('profiles')
      .select('display_name')
      .eq('id', profileId)
      .maybeSingle()
    if (inviter?.display_name) inviterName = inviter.display_name as string
  } catch {
    // Keep the fallback; the greeting is cosmetic, never a gate.
  }
  const spaceName = space.brandName ?? space.name

  // Enqueue the teammate invite email best-effort. The invite row is already written when
  // this runs, so a mail hiccup (a queue blip) must NEVER fail invite creation — the owner
  // still gets the copyable accept link in the UI. A re-invite refreshes the token and
  // resends the current link, which is intended. Suppression is enforced at the outbox
  // drain (sendRawEmail); an invitee is a stranger with no profileId/consent to weigh, so
  // this is transactional/relationship mail, exactly like the Circle + claim invites.
  const deliverInvite = async (acceptToken: string, inviteId: string) => {
    // Somebody picked by name is already here, so the invite also reaches their Inbox. An address is
    // never matched to an account for the inviter, so an email invite stays email only.
    if (invitedProfileId) {
      try {
        const { scheduleTeamInviteNotice } = await import('@/lib/collective/notices')
        scheduleTeamInviteNotice({ spaceId, inviteId, profileId: invitedProfileId, actorId: profileId })
      } catch (e) {
        console.error('[createInvite] invite notice failed', e)
      }
    }
    try {
      await sendInviteEmail({
        to: normalizedEmail,
        inviterName,
        contextName: spaceName,
        contextKind: 'space',
        inviteUrl: inviteAcceptUrl(acceptToken),
      })
    } catch (e) {
      console.error('[createInvite] invite email enqueue failed', e)
    }
  }

  try {
    // Is there already a LIVE invite for this email in this Space? Refresh it in place (the email is
    // stored lower-cased, so the comparison matches the partial-unique index's lower(email)).
    let existing: InviteRow | null = null
    try {
      const { data } = await invitesTable()
        .select(INVITE_COLS)
        .eq('space_id', spaceId)
        .eq('email', normalizedEmail)
        .eq('status', 'pending')
        .maybeSingle()
      existing = data
    } catch {
      existing = null
    }

    if (existing) {
      const { data, error } = await invitesTable()
        .update({
          role: cleanRole, token, invited_by: profileId, expires_at: expiresAt,
          invited_profile_id: invitedProfileId ?? existing.invited_profile_id ?? null,
        })
        .eq('id', existing.id)
        .eq('token', existing.token)
        .eq('status', 'pending')
        .select(INVITE_COLS)
        .maybeSingle()
      if (error || !data) return fail('Could not create the invite. Try again.')
      const invite = mapInvite(data)
      if (!invite) return fail('Could not create the invite. Try again.')
      await deliverInvite(invite.token, invite.id)
      return ok({ invite, acceptUrl: inviteAcceptUrl(invite.token) })
    }

    const { data, error } = await invitesTable()
      .insert([
        {
          space_id: spaceId,
          email: normalizedEmail,
          role: cleanRole,
          token,
          status: 'pending',
          invited_by: profileId,
          expires_at: expiresAt,
          invited_profile_id: invitedProfileId,
        },
      ])
      .select(INVITE_COLS)
      .maybeSingle()
    if (error || !data) return fail('Could not create the invite. Try again.')
    const invite = mapInvite(data)
    if (!invite) return fail('Could not create the invite. Try again.')
    await deliverInvite(invite.token, invite.id)
    return ok({ invite, acceptUrl: inviteAcceptUrl(invite.token) })
  } catch {
    return fail('Could not create the invite. Try again.')
  }
}

/**
 * A Space's PENDING invites, newest first. Gated on canManageMembers (owner / admin). The owner list
 * renders these with their role + a copyable accept link + a revoke control. FAIL-SAFE to [] for an
 * anonymous / unauthorized caller or any error; unknown roles/statuses are dropped (fail-closed).
 */
export async function listInvites(spaceId: string, opts: { onUnreadable?: () => void } = {}): Promise<SpaceInvite[]> {
  const profileId = await getMyProfileId()
  if (!profileId) return []
  const space = await getSpaceById(spaceId)
  if (!space || space.id !== spaceId || space.status !== 'active') return []
  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  if (!caps.canManageMembers) return []

  const unreadable = () => {
    opts.onUnreadable?.()
    return []
  }
  const result: SpaceInvite[] = []
  const pageSize = 1000
  try {
    for (let start = 0; start < 50_000; start += pageSize) {
      const { data, error } = await invitesTable()
        .select(INVITE_COLS)
        .eq('space_id', spaceId)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .order('id')
        .range(start, start + pageSize - 1)
      if (error || !data) return unreadable()
      for (const row of data) {
        const invite = mapInvite(row)
        if (invite) result.push(invite)
      }
      if (data.length < pageSize) return result
    }
  } catch {
    return unreadable()
  }
  return unreadable()
}

/**
 * Revoke a pending invite. Reads the row (admin client) to resolve its Space, gates on
 * canManageMembers for THAT Space (owner / admin), then flips status to 'revoked' (which frees the
 * one-live-invite slot so the email can be re-invited). Fail-closed on permission.
 */
export async function revokeInvite(inviteId: string): Promise<ActionResult> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to manage invites.')

  let row: InviteRow | null = null
  try {
    const { data } = await invitesTable().select(INVITE_COLS).eq('id', inviteId).maybeSingle()
    row = data
  } catch {
    row = null
  }
  if (!row) return fail('Invite not found.')

  const space = await getSpaceById(row.space_id)
  if (!space || space.status !== 'active') return fail('Space not found.')
  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  if (!caps.canManageMembers)
    return fail('You do not have permission to manage invites for this space.')

  try {
    const { data, error } = await invitesTable().update({ status: 'revoked' })
      .eq('id', inviteId).eq('status', 'pending').eq('token', row.token)
      .select(INVITE_COLS).maybeSingle()
    if (!data || error) return fail('Could not revoke the invite. Try again.')
  } catch {
    return fail('Could not revoke the invite. Try again.')
  }
  return ok()
}

/**
 * Accept an invite by its token, for the AUTHENTICATED invitee. Validates that the token resolves to
 * a PENDING, NOT-EXPIRED invite, then seats the caller in space_members at the invite's role
 * and consumes the invitation in the same transaction. Returns the Space slug on success
 * so the route can redirect into the Space. Fail-closed: an unknown / expired / already-used token,
 * or an anonymous caller, never seats anyone.
 *
 * A copied link still requires the verified account it was addressed to. A revoked issuer or
 * suspended recipient cannot recover access by opening an older invitation.
 */
export async function acceptInvite(
  token: string,
): Promise<ActionResult<{ spaceSlug: string }>> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to accept this invite.')

  const clean = typeof token === 'string' ? token.trim() : ''
  if (!clean) return fail('This invite link is not valid.')

  let row: InviteRow | null = null
  try {
    const { data } = await invitesTable().select(INVITE_COLS).eq('token', clean).maybeSingle()
    row = data
  } catch {
    row = null
  }
  const invite = row ? mapInvite(row) : null
  if (!invite) return fail('This invite link is not valid.')
  if (invite.status !== 'pending') {
    // The person who used it, opening it again (a refresh, the email link after the bell): they are on the
    // team, so it takes them there. Nothing is written, and anyone else still hears that it was used.
    if (invite.status === 'accepted' && (await readSpaceMembershipFresh(invite.spaceId, profileId))?.status === 'active') {
      const joined = await getSpaceById(invite.spaceId)
      if (joined?.status === 'active') return ok({ spaceSlug: joined.slug })
    }
    return fail('This invite has already been used.')
  }
  if (isExpired(invite.expiresAt)) return fail('This invite has expired. Ask for a new one.')

  // Compared with the stored row: `invite.email` is what the INVITER may see, and is null for anyone picked by handle.
  const recipient = await getCachedUser()
  const address = normalizeEmail(recipient?.email)
  if (!address || !recipient?.id || !recipient.email_confirmed_at || address !== normalizeEmail(row?.email)) {
    return fail('Sign in with the verified email address that received this invite.')
  }
  const space = await getSpaceById(invite.spaceId)
  if (!space || space.id !== invite.spaceId || space.status !== 'active')
    return fail('That space is no longer available.')

  // SEAT-LIMIT ENFORCEMENT at the moment the seat is actually taken (Phase D, ADR-465). An invite can
  // sit pending while other operators fill the licensed seats, so re-check here, not only at create.
  // GATED on billingLive() (grant-all while OFF). SKIP the check when the invitee is ALREADY an active
  // operator member at THIS Space (re-accepting an idempotent invite, or accepting a fresh invite that
  // does not raise their seat-consuming status), so a no-op re-accept never falsely trips the wall: in
  // that case accepting consumes no NEW seat. Only a person who is NOT yet a counted operator is gated.
  const existingMembership = await readSpaceMembershipFresh(invite.spaceId, profileId)
  if (existingMembership?.status === 'suspended') return fail('Ask the space owner to restore your access.')
  const alreadyCountedOperator =
    existingMembership?.status === 'active' && operatorRoleConsumesSeat(existingMembership.role)
  let seatLimit: number | null = null
  if (!alreadyCountedOperator) {
    const seatCheck = await checkSeatForOperatorInvite(invite.spaceId, invite.role)
    seatLimit = seatCheck.enforcedLimit ?? null
    if (!seatCheck.allowed)
      return fail(seatCheck.reason ?? 'This space has no operator seats left. Ask the owner to add a seat.')
  }

  // Check the issuer independently of the recipient's session. A platform preview must
  // never make another person's withdrawn grant valid.
  if (!invite.invitedBy) return fail('Ask the space owner for a new invite.')
  if (space.ownerProfileId !== invite.invitedBy) {
    const issuer = await readSpaceMembershipFresh(invite.spaceId, invite.invitedBy)
    if (issuer?.status !== 'active' || issuer.role !== 'admin') {
      const { networkCentralAdminReach } = await import('@/lib/collective/network-tools-store')
      if (!(await networkCentralAdminReach(invite.spaceId, invite.invitedBy)))
        return fail('Ask the space owner for a new invite.')
    }
  }

  // Never fall back to separate writes: a crash after consuming the link used to strand
  // the invitee. This typed boundary is local until schema types are regenerated.
  const grant = {
    role: acceptedInviteRole(existingMembership, invite.role),
    expected: existingMembership && {
      id: existingMembership.id, role: existingMembership.role, status: existingMembership.status,
    },
  }
  const args = {
    p_space_id: invite.spaceId, p_invite_id: invite.id, p_token: clean,
    p_profile_id: profileId, p_auth_user_id: recipient.id, p_verified_email: address,
    p_expected: grant.expected, p_role: grant.role, p_seat_limit: seatLimit,
  }
  try {
    const db = createAdminClient() as unknown as {
      rpc(name: 'accept_space_team_invite', input: typeof args): Promise<{ data: string | null; error: unknown }>
    }
    const { data, error } = await db.rpc('accept_space_team_invite', args)
    if (error) return fail('Could not confirm your membership. Check your spaces and try again.')
    if (data === 'full') return fail('This space has no operator seats left. Ask the owner to add a seat.')
    if (data !== 'accepted') return fail('This invite is no longer available. Ask for a new one.')
  } catch {
    return fail('Could not confirm your membership. Check your spaces and try again.')
  }
  // Team-room reconciliation also runs on the management surface. It must never
  // convert a committed membership into a failed one if that refresh is interrupted.
  try { await syncSpaceTeamRooms([invite.spaceId]) } catch { /* next render reconciles */ }

  return ok({ spaceSlug: space.slug })
}

/* ── Invite by @handle ────────────────────────────────────────────────────────
 *
 * Inviting by EMAIL is backwards when the person is already on Frequency: the owner has to know an
 * address the product never shows them, and with email delivery not yet shipped they then have to
 * hand over the accept link by some other channel anyway. This pair adds the missing path — find
 * the teammate, invite the teammate — without adding a second invite mechanism.
 *
 * 🔴 THE EMAIL NEVER CROSSES TO THE CLIENT. The obvious implementation is "search returns the
 * profile's email, the form posts it to createInvite". That would turn a team-invite box into an
 * email-address lookup for any Space owner, on any member, by handle — a privacy leak wearing a
 * feature's clothes. So the search returns PUBLIC identity only, and `inviteByProfile` resolves the
 * address server-side from the profile id it was given.
 *
 * `inviteByProfile` deliberately DELEGATES to createInvite rather than duplicating it: the seat
 * check, the token, the 14-day expiry, the refresh-an-existing-invite branch and the email enqueue
 * are all one implementation. This is a new way to reach the same door, not a second door.
 */

/**
 * Members the caller could invite to this Space, matched on display name or @handle.
 *
 * Gated on canManageMembers and FAIL-SAFE: a caller who cannot manage the team gets `[]`, not an
 * error, so this never doubles as a probe for whether a Space exists.
 *
 * SEC-10 (mirrors searchMembersToLink in app/(main)/connections/actions.ts): each column is matched
 * with a parameterized `.ilike()` and the results merged, rather than interpolating the term into a
 * `.or()` filter string — PostgREST parses that string for its own operators and delimiters, so a
 * term containing them would change the query's meaning. Only the wildcards need escaping here.
 */
export async function searchTeamCandidates(spaceId: string, q: string): Promise<TeamCandidate[]> {
  const profileId = await getMyProfileId()
  if (!profileId) return []
  const term = q.trim().replace(/^@/, '')
  if (term.length < 2) return []

  const space = await getSpaceById(spaceId)
  if (!space || space.id !== spaceId || space.status !== 'active') return []
  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  if (!caps.canManageMembers) return []

  const admin = createAdminClient()
  const pattern = `%${term.replace(/[%_\\]/g, (c) => `\\${c}`)}%`
  const base = () =>
    admin
      .from('profiles')
      .select('id, display_name, handle, avatar_url')
      .eq('is_active', true)
      .limit(8)
  const [byName, byHandle] = await Promise.all([
    base().ilike('display_name', pattern),
    base().ilike('handle', pattern),
  ])

  // Everyone already seated, plus the owner, so the picker never offers someone who is on the team.
  const seated = new Set<string>()
  if (space.ownerProfileId) seated.add(space.ownerProfileId)
  for (const m of await listSpaceMembers(spaceId)) seated.add(m.profileId)

  type Row = { id: string; display_name: string | null; handle: string | null; avatar_url: string | null }
  const merged = new Map<string, TeamCandidate>()
  for (const p of [...((byName.data ?? []) as Row[]), ...((byHandle.data ?? []) as Row[])]) {
    if (seated.has(p.id) || merged.has(p.id)) continue
    merged.set(p.id, {
      id: p.id,
      displayName: p.display_name,
      handle: p.handle,
      avatarUrl: p.avatar_url,
    })
  }
  return [...merged.values()].slice(0, 8)
}

/**
 * Invite an existing member, identified by profile id, at a role.
 *
 * Resolves the account email server-side (lib/profiles/account-email.ts — the address lives in
 * `auth.users`, never in `public.profiles`) and hands it to createInvite, which remains the single
 * authority for permission, seats, token and expiry. The caller never learns the address, and a
 * caller who cannot manage the team is refused by createInvite exactly as it refuses an email invite.
 */
export async function inviteByProfile(
  spaceId: string,
  profileId: string,
  role: SpaceRole,
): Promise<ActionResult<CreatedInvite>> {
  if (!profileId) return fail('Pick a teammate to invite.')
  const { profileAccountEmail } = await import('@/lib/profiles/account-email')
  const email = await profileAccountEmail(profileId)
  // Deliberately vague: whether a given profile has a usable address is not something a Space owner
  // needs to learn from a failed invite.
  if (!email) return fail('That member cannot be invited by handle yet. Invite them by email instead.')
  return createInvite(spaceId, email, role, profileId)
}

// History is read-only. No invite token or inviter profile ever crosses this seam.
export async function listInvitationHistory(spaceId: string) {
  try {
    const caller = await getMyProfileId()
    if (!caller) return null
    const space = await getSpaceById(spaceId)
    if (!space || space.id !== spaceId || space.status !== 'active') return null
    const caps = await getSpaceCapabilities(space, caller, { freshMembership: true })
    if (!caps.canManageMembers) return null
    const { data, error } = await invitesTable()
      .select(`id,email,role,status,created_at,expires_at,${INVITEE}`)
      .eq('space_id', spaceId).order('created_at', { ascending: false }).limit(20)
    if (error || !data) return null
    return data.flatMap(row => {
      if (!isSpaceRole(row.role) || !isInviteStatus(row.status)) return []
      const state = row.status === 'pending' && isExpired(row.expires_at) ? 'expired' : row.status
      return [{ id: row.id, ...shownInvitee(row), role: row.role, createdAt: row.created_at, state }]
    })
  } catch {
    return null
  }
}
