import { describe, it, expect, beforeEach, vi } from 'vitest'

// SPACE INVITES (ENTITY-SPACES-SYSTEM §3.2, the team layer). What is locked here, all network-free
// (the supabase admin client + auth + store + capability + membership-seat seams are mocked):
//   1. PURE helpers are fail-closed: email normalization rejects junk + lower-cases; role defaults to
//      'editor'; tokens are unique + non-empty; expiry treats a missing / unparseable value as
//      EXPIRED.
//   2. PERMISSION GATING on the actions: createInvite / listInvites / revokeInvite require
//      canManageMembers (owner / admin). An anonymous or non-manager caller is rejected (nothing is
//      written / [] is returned).
//   3. ACCEPT seats the invitee: a pending, not-expired token seats them through the service RPC at the
//      invite's role and marks the invite accepted. An unknown / expired / already-used token, or an
//      anonymous caller, seats no one (fail-closed).

// ── Mock the caller identity + Space resolver + capability seam (toggled per test) ──────────────
let currentProfileId: string | null = 'owner-0000-4000-a000-0000000ownr'
let recipient = { id: 'local-user', email: 'teammate@example.com', email_confirmed_at: '2026-01-01T00:00:00Z' }
vi.mock('@/lib/collective/network-tools-store', () => ({ networkCentralAdminReach: async () => false }))
vi.mock('@/lib/auth', () => ({
  getCachedUser: async () => recipient,
  getMyProfileId: async () => currentProfileId,
}))

let resolvedSpace: {
  id: string
  slug: string
  status: string
  ownerProfileId?: string | null
  name?: string
  brandName?: string | null
} | null = {
  id: 'space-1',
  slug: 'river-studio', status: 'active',
  ownerProfileId: 'owner-0000-4000-a000-0000000ownr',
  name: 'River Studio',
  brandName: null,
}
vi.mock('./store', () => ({
  getSpaceById: async () => resolvedSpace,
}))

// Email sender seam — createInvite enqueues the shared invite email with the accept link. The
// outbox itself is exercised elsewhere; here we only prove createInvite hands sendInviteEmail the
// right invite (recipient, Space context, join link) and that a mail hiccup never fails the invite.
const { sendInviteEmail } = vi.hoisted(() => ({
  sendInviteEmail: vi.fn<(...args: unknown[]) => Promise<void>>(async () => {}),
}))
vi.mock('@/lib/email', () => ({ sendInviteEmail }))
const teamInviteNotice = vi.hoisted(() => vi.fn())
vi.mock('@/lib/collective/notices', () => ({ scheduleTeamInviteNotice: teamInviteNotice }))

let canManageMembers = true
vi.mock('./entitlements', () => ({
  getSpaceCapabilities: async () => ({
    isOwner: canManageMembers,
    isAdmin: canManageMembers,
    role: canManageMembers ? 'admin' : null,
    canEditProfile: canManageMembers,
    canManageMembers,
    canInvite: canManageMembers,
  }),
}))

// addSpaceMember is the seat seam (spied so we can assert the invitee is seated at the invite's role
// + active). isSpaceRole stays REAL so the row-mapper's fail-closed behaviour is exercised. The spy is
// created via vi.hoisted so the (hoisted) vi.mock factory can close over it.
const { addSpaceMember, existing, syncRooms } = vi.hoisted(() => ({
  syncRooms: vi.fn(),
  addSpaceMember: vi.fn<(...args: unknown[]) => Promise<{ id: string } | null>>(async () => ({
    id: 'm1',
  })),
  // The invitee's current membership row at the Space, if any (acceptInvite reads it).
  existing: { row: null as { id?: string; role: string; status: string } | null },
}))
vi.mock('./membership', async () => {
  const actual = await vi.importActual<typeof import('./membership')>('./membership')
  return { ...actual, listSpaceMembers: async () => [{ profileId: 'seated' }], syncSpaceTeamRooms: syncRooms, getSpaceMembership: async () => existing.row, readSpaceMembershipFresh: async () => existing.row }
})

// ── A chainable admin-client mock backed by an in-memory invites store ──────────────────────────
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
}
const db = {
  invites: [] as InviteRow[],
  updates: [] as { id: string; patch: Record<string, unknown> }[],
}

function invitesBuilder() {
  let begin = 0
  let end = 1000
  const filters: { space_id?: string; status?: string; id?: string; email?: string; token?: string } =
    {}
  let pendingInsert: Record<string, unknown> | null = null
  let pendingUpdate: Record<string, unknown> | null = null
  let expiresAfter = ''
  const api = {
    gt(col: string, value: string) {
      expect(col).toBe('expires_at')
      expiresAfter = value
      return api
    },
    select() {
      return api
    },
    eq(col: string, val: string) {
      ;(filters as Record<string, string>)[col] = val
      return api
    },
    range(from: number, to: number) {
      begin = from
      end = to + 1
      return api
    },
    limit() { return api },
    order() {
      return api
    },
    insert(rows: Record<string, unknown>[]) {
      pendingInsert = rows[0] ?? null
      return api
    },
    update(patch: Record<string, unknown>) {
      pendingUpdate = patch
      return api
    },
    async maybeSingle() {
      // After an insert: append the new row and return it.
      if (pendingInsert) {
        const row = pendingInsert
        pendingInsert = null
        const stored: InviteRow = {
          id: `inv${db.invites.length}`,
          space_id: String(row.space_id),
          email: String(row.email),
          role: String(row.role),
          token: String(row.token),
          status: String(row.status),
          invited_by: (row.invited_by as string | null) ?? null,
          expires_at: String(row.expires_at),
          created_at: new Date().toISOString(),
          invited_profile_id: (row.invited_profile_id as string | null) ?? null,
        }
        db.invites.push(stored)
        return { data: stored, error: null }
      }
      // After an update with .eq('id', …).select().maybeSingle(): patch the row, then return it.
      if (pendingUpdate) {
        const patch = pendingUpdate
        pendingUpdate = null
        const target = db.invites.find(r =>
          r.expires_at > expiresAfter &&
          Object.entries(filters).every(([key, value]) => r[key as keyof InviteRow] === value),
        )
        if (target) {
          Object.assign(target, patch)
          db.updates.push({ id: target.id, patch })
          return { data: target, error: null }
        }
        return { data: null, error: null }
      }
      // A plain read by id / token / email+status (the live-invite check).
      const found =
        db.invites.find(
          (r) =>
            (filters.id == null || r.id === filters.id) &&
            (filters.token == null || r.token === filters.token) &&
            (filters.email == null || r.email === filters.email) &&
            (filters.space_id == null || r.space_id === filters.space_id) &&
            (filters.status == null || r.status === filters.status),
        ) ?? null
      return { data: found, error: null }
    },
    then(resolve: (r: { data: InviteRow[] | null; error: null }) => unknown) {
      // An update awaited WITHOUT a trailing maybeSingle (revoke / accept-marking) resolves here.
      if (pendingUpdate) {
        const patch = pendingUpdate
        pendingUpdate = null
        const target = db.invites.find(r =>
          r.expires_at > expiresAfter &&
          Object.entries(filters).every(([key, value]) => r[key as keyof InviteRow] === value),
        )
        if (target) {
          Object.assign(target, patch)
          db.updates.push({ id: target.id, patch })
        }
        return Promise.resolve(resolve({ data: null, error: null }))
      }
      let data = db.invites.filter(
        (r) =>
          (filters.space_id == null || r.space_id === filters.space_id) &&
          (filters.status == null || r.status === filters.status),
      )
      data = [...data].sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
      return Promise.resolve(resolve({ data: data.slice(begin, end), error: null }))
    },
  }
  return api
}

// Model the single RPC transaction. The PostgreSQL fixture separately exercises the actual locks.
const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
  expect(name).toBe('accept_space_team_invite')
  expect(args.p_auth_user_id).toBe('local-user')
  const invitation = db.invites.find(row => row.id === args.p_invite_id && row.token === args.p_token &&
    row.space_id === args.p_space_id && row.status === 'pending' && row.email === args.p_verified_email)
  if (!invitation) return { data: 'unavailable', error: null }
  invitation.status = 'accepted'
  const seated = await addSpaceMember({
    spaceId: args.p_space_id, profileId: args.p_profile_id, role: args.p_role, status: 'active',
  })
  if (seated) return { data: 'accepted', error: null }
  invitation.status = args.p_expected ? 'revoked' : 'pending'
  return { data: args.p_expected ? 'stale' : null, error: null }
})
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: (table: string) => table === 'profiles' ? profileSearch() : invitesBuilder(), rpc }),
}))

import {
  normalizeEmail,
  normalizeInviteRole,
  acceptedInviteRole,
  generateInviteToken,
  inviteAcceptUrl,
  isExpired,
  isInviteStatus,
  createInvite,
  listInvites,
  searchTeamCandidates,
  listInvitationHistory,
  revokeInvite,
  acceptInvite,
} from './invites'
import { inviteeLabel } from './invites-shared'
import { isError } from '@/lib/action-result'

const FUTURE = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
const PAST = new Date(Date.now() - 1000).toISOString()

function seedInvite(partial: Partial<InviteRow> = {}): InviteRow {
  const row: InviteRow = {
    id: partial.id ?? 'inv-seed',
    space_id: partial.space_id ?? 'space-1',
    email: partial.email ?? 'teammate@example.com',
    role: partial.role ?? 'editor',
    token: partial.token ?? 'tok-seed',
    status: partial.status ?? 'pending',
    invited_by: partial.invited_by ?? 'owner-0000-4000-a000-0000000ownr',
    expires_at: partial.expires_at ?? FUTURE,
    created_at: partial.created_at ?? new Date().toISOString(),
  }
  db.invites.push(row)
  return row
}

beforeEach(() => {
  recipient = { id: 'local-user', email: 'teammate@example.com', email_confirmed_at: '2026-01-01T00:00:00Z' }
  existing.row = null
  db.invites = []
  db.updates = []
  currentProfileId = 'owner-0000-4000-a000-0000000ownr'
  resolvedSpace = {
    id: 'space-1',
    slug: 'river-studio', status: 'active',
    ownerProfileId: 'owner-0000-4000-a000-0000000ownr',
    name: 'River Studio',
    brandName: null,
  }
  canManageMembers = true
  syncRooms.mockReset()
  rpc.mockClear()
  addSpaceMember.mockClear()
  addSpaceMember.mockResolvedValue({ id: 'm1' })
  sendInviteEmail.mockClear()
  teamInviteNotice.mockClear()
  sendInviteEmail.mockResolvedValue(undefined)
})

describe('pure helpers (fail-closed)', () => {
  it('normalizeEmail trims + lower-cases, and rejects junk', () => {
    expect(normalizeEmail('  Teammate@Example.COM ')).toBe('teammate@example.com')
    expect(normalizeEmail('a@b.co')).toBe('a@b.co')
    expect(normalizeEmail('no-at-sign')).toBeNull()
    expect(normalizeEmail('no@domain')).toBeNull()
    expect(normalizeEmail('two @spaces.com')).toBeNull()
    expect(normalizeEmail('')).toBeNull()
    expect(normalizeEmail(42)).toBeNull()
  })

  it('acceptedInviteRole only ever raises a role', () => {
    expect(acceptedInviteRole(null, 'editor')).toBe('editor')
    expect(acceptedInviteRole({ role: 'viewer', status: 'active' }, 'editor')).toBe('editor')
    expect(acceptedInviteRole({ role: 'admin', status: 'active' }, 'editor')).toBe('admin')
    expect(acceptedInviteRole({ role: 'moderator', status: 'active' }, 'admin')).toBe('admin')
    expect(acceptedInviteRole({ role: 'admin', status: 'suspended' }, 'editor')).toBe('editor')
  })

  it('normalizeInviteRole defaults unknowns to editor', () => {
    expect(normalizeInviteRole('admin')).toBe('admin')
    expect(normalizeInviteRole('viewer')).toBe('viewer')
    expect(normalizeInviteRole('overlord')).toBe('editor')
    expect(normalizeInviteRole(undefined)).toBe('editor')
  })

  it('generateInviteToken is non-empty + unique enough', () => {
    const a = generateInviteToken()
    const b = generateInviteToken()
    expect(a).toBeTruthy()
    expect(a).not.toBe(b)
    expect(a).not.toContain('-')
  })

  it('inviteAcceptUrl builds an absolute /spaces/invite/<token> link', () => {
    expect(inviteAcceptUrl('abc123')).toMatch(/\/spaces\/invite\/abc123$/)
  })

  it('isExpired treats missing / unparseable / past as expired, future as live', () => {
    expect(isExpired(undefined)).toBe(true)
    expect(isExpired('not-a-date')).toBe(true)
    expect(isExpired(PAST)).toBe(true)
    expect(isExpired(FUTURE)).toBe(false)
  })

  it('isInviteStatus is fail-closed', () => {
    expect(isInviteStatus('pending')).toBe(true)
    expect(isInviteStatus('accepted')).toBe(true)
    expect(isInviteStatus('revoked')).toBe(true)
    expect(isInviteStatus('zombie')).toBe(false)
    expect(isInviteStatus(7)).toBe(false)
  })
})

describe('createInvite — gated on canManageMembers', () => {
  it('an owner / admin creates a pending invite and gets the accept link', async () => {
    const result = await createInvite('space-1', 'Teammate@Example.com', 'moderator')
    expect(isError(result)).toBe(false)
    if (isError(result)) return
    expect(result.data.invite.email).toBe('teammate@example.com') // normalized
    expect(result.data.invite.role).toBe('moderator')
    expect(result.data.invite.status).toBe('pending')
    expect(result.data.acceptUrl).toContain(result.data.invite.token)
    expect(db.invites).toHaveLength(1)
  })

  it('a non-manager is rejected and nothing is written', async () => {
    canManageMembers = false
    const result = await createInvite('space-1', 'teammate@example.com', 'editor')
    expect(isError(result)).toBe(true)
    expect(db.invites).toHaveLength(0)
  })

  it('an anonymous caller is rejected', async () => {
    currentProfileId = null
    const result = await createInvite('space-1', 'teammate@example.com', 'editor')
    expect(isError(result)).toBe(true)
    expect(db.invites).toHaveLength(0)
  })

  it('rejects an invalid email before any write', async () => {
    const result = await createInvite('space-1', 'not-an-email', 'editor')
    expect(isError(result)).toBe(true)
    expect(db.invites).toHaveLength(0)
  })

  it('re-inviting the same email REFRESHES the live invite in place (one pending row)', async () => {
    const first = await createInvite('space-1', 'teammate@example.com', 'editor')
    const second = await createInvite('space-1', 'TEAMMATE@example.com', 'admin')
    expect(isError(first)).toBe(false)
    expect(isError(second)).toBe(false)
    if (isError(second)) return
    expect(db.invites.filter((r) => r.status === 'pending')).toHaveLength(1)
    expect(second.data.invite.role).toBe('admin') // role refreshed
  })

  it('emails the invitee the accept link (Space-context transactional invite)', async () => {
    const result = await createInvite('space-1', 'teammate@example.com', 'editor')
    expect(isError(result)).toBe(false)
    if (isError(result)) return
    expect(sendInviteEmail).toHaveBeenCalledTimes(1)
    expect(sendInviteEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'teammate@example.com',
        contextKind: 'space',
        contextName: 'River Studio',
        inviteUrl: result.data.acceptUrl,
      }),
    )
  })

  it('RE-invite resends the refreshed link (matches Circle resend-on-reinvite)', async () => {
    await createInvite('space-1', 'teammate@example.com', 'editor')
    const second = await createInvite('space-1', 'teammate@example.com', 'admin')
    expect(isError(second)).toBe(false)
    if (isError(second)) return
    expect(sendInviteEmail).toHaveBeenCalledTimes(2)
    expect(sendInviteEmail).toHaveBeenLastCalledWith(
      expect.objectContaining({ to: 'teammate@example.com', inviteUrl: second.data.acceptUrl }),
    )
  })

  it('a mail hiccup does NOT fail invite creation (fail-safe)', async () => {
    sendInviteEmail.mockRejectedValueOnce(new Error('queue down'))
    const result = await createInvite('space-1', 'teammate@example.com', 'editor')
    expect(isError(result)).toBe(false) // the invite row is still written + returned
    expect(db.invites.filter((r) => r.status === 'pending')).toHaveLength(1)
  })

  it('does not email when the caller is not a manager (nothing written, nothing sent)', async () => {
    canManageMembers = false
    const result = await createInvite('space-1', 'teammate@example.com', 'editor')
    expect(isError(result)).toBe(true)
    expect(sendInviteEmail).not.toHaveBeenCalled()
  })
})

describe('listInvites — gated on canManageMembers', () => {
  it('keeps every open invitation after the first thousand', async () => {
    for (let i = 0; i < 1003; i++) {
      seedInvite({ id: 'invite-' + i, email: 'teammate-' + i + '@example.org', token: 'token-' + i })
    }
    const pending = await listInvites('space-1')
    expect(new Set(pending.map((invite) => invite.id)).size).toBe(1003)
  })

  it('returns only PENDING invites for the Space, newest first', async () => {
    seedInvite({ id: 'a', token: 't-a', created_at: '2026-01-01T00:00:00Z' })
    seedInvite({ id: 'b', email: 'second@example.com', token: 't-b', created_at: '2026-02-01T00:00:00Z' })
    seedInvite({ id: 'c', email: 'old@example.com', token: 't-c', status: 'accepted' })
    seedInvite({ id: 'd', space_id: 'space-2', email: 'other@example.com', token: 't-d' })
    const list = await listInvites('space-1')
    expect(list.map((i) => i.id)).toEqual(['b', 'a']) // accepted + other-space dropped, newest first
  })

  it('a non-manager gets [] (fail-safe)', async () => {
    seedInvite()
    canManageMembers = false
    expect(await listInvites('space-1')).toEqual([])
  })

  it('drops a row with an unknown role (fail-closed)', async () => {
    seedInvite({ id: 'bad', role: 'overlord', token: 't-bad' })
    expect(await listInvites('space-1')).toEqual([])
  })
})

describe('revokeInvite — gated on canManageMembers', () => {
  it('an owner / admin revokes a pending invite (status -> revoked)', async () => {
    seedInvite({ id: 'rev-me', token: 't-rev' })
    const result = await revokeInvite('rev-me')
    expect(isError(result)).toBe(false)
    expect(db.invites.find((r) => r.id === 'rev-me')?.status).toBe('revoked')
  })

  it('a non-manager cannot revoke', async () => {
    seedInvite({ id: 'rev-me', token: 't-rev' })
    canManageMembers = false
    const result = await revokeInvite('rev-me')
    expect(isError(result)).toBe(true)
    expect(db.invites.find((r) => r.id === 'rev-me')?.status).toBe('pending')
  })

  it('an unknown invite id fails', async () => {
    const result = await revokeInvite('nope')
    expect(isError(result)).toBe(true)
  })
})

describe('acceptInvite — seats the authenticated invitee, fail-closed otherwise', () => {
  it('seats someone picked by name, whose address the inviter never sees (LIVE-4745)', async () => {
    Object.assign(seedInvite(), { invited_profile_id: 'local-member', invitee: { display_name: 'Omar', handle: 'omar' } })
    currentProfileId = 'local-member'
    recipient.email = 'someone-else@example.com'
    expect(await acceptInvite('tok-seed')).toHaveProperty('error')
    recipient.email = 'teammate@example.com'
    expect(await acceptInvite('tok-seed')).toMatchObject({ data: { spaceSlug: 'river-studio' } })
  })

  it('takes a teammate who opens their used invite again to the Space, and nobody else (LIVE-4747)', async () => {
    seedInvite({ status: 'accepted' })
    currentProfileId = 'local-member'
    expect(await acceptInvite('tok-seed')).toHaveProperty('error')
    existing.row = { status: 'suspended', role: 'editor' }
    expect(await acceptInvite('tok-seed')).toHaveProperty('error')
    existing.row = { status: 'active', role: 'editor' }
    expect(await acceptInvite('tok-seed')).toMatchObject({ data: { spaceSlug: 'river-studio' } })
    db.invites[0].status = 'revoked'
    expect(await acceptInvite('tok-seed')).toHaveProperty('error')
    expect(addSpaceMember).not.toHaveBeenCalled()
  })

  it('tells a person picked by name in the app, and never an address (LIVE-4745)', async () => {
    await createInvite('space-1', 'teammate@example.com', 'editor', 'local-member')
    expect(teamInviteNotice).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ profileId: 'local-member', spaceId: 'space-1' }))
    await createInvite('space-1', 'stranger@example.com', 'editor')
    expect(teamInviteNotice).toHaveBeenCalledTimes(1)
  })

  it('retries an interrupted transaction, including when the later room refresh fails', async () => {
    seedInvite()
    currentProfileId = 'local-member'
    rpc.mockRejectedValueOnce(new Error('interrupted'))
    expect(await acceptInvite('tok-seed')).toHaveProperty('error')
    expect(db.invites[0].status).toBe('pending')
    expect(syncRooms).not.toHaveBeenCalled()
    syncRooms.mockRejectedValueOnce(new Error('room refresh interrupted'))
    expect(await acceptInvite('tok-seed')).toMatchObject({ data: { spaceSlug: 'river-studio' } })
    expect(syncRooms).toHaveBeenCalledWith(['space-1'])
    expect(await acceptInvite('tok-seed')).toHaveProperty('error')
    expect(addSpaceMember).toHaveBeenCalledTimes(1)
  })

  it('allows a single claim across concurrent accepts and blocks late revocation', async () => {
    seedInvite({ id: 'once', token: 'same-token' })
    currentProfileId = 'local-member'
    recipient.email = ' TEAMMATE@example.com '
    const results = await Promise.all([acceptInvite('same-token'), acceptInvite('same-token')])
    expect(results.filter(isError)).toHaveLength(1)
    expect(addSpaceMember).toHaveBeenCalledTimes(1)
    expect(db.invites[0].status).toBe('accepted')
    currentProfileId = resolvedSpace!.ownerProfileId!
    expect(await revokeInvite('once')).toHaveProperty('error')
    expect(db.invites[0].status).toBe('accepted')
  })

  it('keeps the invitation pending for the intended verified recipient only', async () => {
    seedInvite()
    recipient.email = 'someone-else@example.com'
    expect(await acceptInvite('tok-seed')).toHaveProperty('error')
    recipient.email = 'teammate@example.com'
    recipient.email_confirmed_at = ''
    expect(await acceptInvite('tok-seed')).toHaveProperty('error')
    expect(db.invites[0].status).toBe('pending')
    expect(addSpaceMember).not.toHaveBeenCalled()
  })

  it('never reactivates a suspended teammate or grants a removed manager’s old invite', async () => {
    currentProfileId = 'local-member'
    seedInvite()
    existing.row = { status: 'suspended', role: 'editor' }
    expect(await acceptInvite('tok-seed')).toHaveProperty('error')
    existing.row = null
    db.invites[0].invited_by = 'former-manager'
    expect(await acceptInvite('tok-seed')).toHaveProperty('error')
    expect(addSpaceMember).not.toHaveBeenCalled()
  })

  it('seats the caller at the invite role + active, and marks the invite accepted', async () => {
    seedInvite({ id: 'acc', token: 'good-token', role: 'moderator', expires_at: FUTURE })
    currentProfileId = 'invitee-000-4000-a000-00000invtee'
    const result = await acceptInvite('good-token')
    expect(isError(result)).toBe(false)
    if (isError(result)) return
    expect(result.data.spaceSlug).toBe('river-studio')
    expect(addSpaceMember).toHaveBeenCalledWith(
      expect.objectContaining({
        spaceId: 'space-1',
        profileId: 'invitee-000-4000-a000-00000invtee',
        role: 'moderator',
        status: 'active',
      }),
    )
    expect(db.invites.find((r) => r.id === 'acc')?.status).toBe('accepted')
  })

  it('never lowers the role of someone already active on the team (owner 2026-12-01)', async () => {
    seedInvite({ id: 'acc2', token: 'admin-token', role: 'editor', expires_at: FUTURE })
    currentProfileId = 'invitee-000-4000-a000-00000invtee'
    existing.row = { role: 'admin', status: 'active' }
    const result = await acceptInvite('admin-token')
    expect(isError(result)).toBe(false)
    expect(addSpaceMember).toHaveBeenCalledWith(expect.objectContaining({ role: 'admin', status: 'active' }))
  })

  it('rejects an anonymous caller (no seat)', async () => {
    seedInvite({ token: 'good-token' })
    currentProfileId = null
    const result = await acceptInvite('good-token')
    expect(isError(result)).toBe(true)
    expect(addSpaceMember).not.toHaveBeenCalled()
  })

  it('rejects an unknown token', async () => {
    const result = await acceptInvite('does-not-exist')
    expect(isError(result)).toBe(true)
    expect(addSpaceMember).not.toHaveBeenCalled()
  })

  it('rejects an already-used (accepted) token', async () => {
    seedInvite({ token: 'used-token', status: 'accepted' })
    const result = await acceptInvite('used-token')
    expect(isError(result)).toBe(true)
    expect(addSpaceMember).not.toHaveBeenCalled()
  })

  it('rejects an expired token', async () => {
    seedInvite({ token: 'old-token', expires_at: PAST })
    const result = await acceptInvite('old-token')
    expect(isError(result)).toBe(true)
    expect(addSpaceMember).not.toHaveBeenCalled()
  })

  it('cannot reuse an upgrade if the existing membership changed during acceptance', async () => {
    seedInvite({ token: 'old-upgrade', role: 'admin' })
    currentProfileId = 'local-member'
    existing.row = { status: 'active', role: 'viewer' }
    addSpaceMember.mockResolvedValueOnce(null)
    expect(await acceptInvite('old-upgrade')).toHaveProperty('error')
    expect(db.invites[0].status).toBe('revoked')
    existing.row = null
    expect(await acceptInvite('old-upgrade')).toHaveProperty('error')
    expect(addSpaceMember).toHaveBeenCalledTimes(1)
  })

  it('does not mark accepted if the seat fails', async () => {
    seedInvite({ id: 'seat-fails', token: 'seat-fail-token' })
    addSpaceMember.mockResolvedValueOnce(null)
    const result = await acceptInvite('seat-fail-token')
    expect(isError(result)).toBe(true)
    expect(db.invites.find((r) => r.id === 'seat-fails')?.status).toBe('pending')
  })
})

// ── Invite by @handle ────────────────────────────────────────────────────────
// The property that matters most here is a NEGATIVE one: no path returns an email address to the
// caller. Everything else is convenience; that one is the difference between a team picker and an
// email-lookup oracle for any Space owner against any member.

describe('TeamCandidate — the shape is the privacy boundary', () => {
  it('carries public identity only, and no email-ish field', async () => {
    // Declared in invites-shared.ts, the CLIENT-safe module, because the picker is a client
    // component and a value/type import from invites.ts would drag the server IO graph into its
    // bundle. invites.ts re-exports it, so server + test imports are unchanged.
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync('lib/spaces/invites-shared.ts', 'utf8'),
    )
    const iface = /export interface TeamCandidate \{([\s\S]*?)\}/.exec(src)?.[1] ?? ''
    expect(iface, 'TeamCandidate interface not found').not.toBe('')
    expect(iface).toMatch(/\bid\b/)
    expect(iface).toMatch(/\bhandle\b/)
    // The whole design rests on this: if a future edit adds an address to the DTO, the client gets
    // it, and searching a handle becomes a way to read a stranger's email.
    expect(iface.toLowerCase()).not.toMatch(/email/)
  })

  it('the search selects no email column from profiles', async () => {
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync('lib/spaces/invites.ts', 'utf8'),
    )
    const fn = /export async function searchTeamCandidates[\s\S]*?\n\}/.exec(src)?.[0] ?? ''
    expect(fn, 'searchTeamCandidates not found').not.toBe('')
    expect(fn).toMatch(/\.select\('id, display_name, handle, avatar_url'\)/)
    expect(fn.toLowerCase()).not.toMatch(/email/)
    // SEC-10: parameterized per-column ilike, never an interpolated .or() filter string.
    expect(fn).toMatch(/\.ilike\(/)
    expect(fn).not.toMatch(/\.or\(/)
    // A term the caller controls must be escaped before it becomes a LIKE pattern.
    expect(fn).toMatch(/replace\(\/\[%_\\\\\]\/g/)
  })

  it('inviteByProfile delegates to createInvite rather than re-implementing the gate', async () => {
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync('lib/spaces/invites.ts', 'utf8'),
    )
    const fn = /export async function inviteByProfile[\s\S]*?\n\}/.exec(src)?.[0] ?? ''
    expect(fn, 'inviteByProfile not found').not.toBe('')
    // One authority for permission, seats, token and expiry. A second implementation is how the
    // two drift and one of them stops checking seats.
    expect(fn).toMatch(/return createInvite\(spaceId, email, role, profileId\)/)
    expect(fn).toMatch(/profileAccountEmail/)
    // It must not hand the resolved address back to the caller in any branch.
    expect(fn).not.toMatch(/ok\(\s*\{[^}]*email/)
  })

  it('the picker posts a profile id, and never carries an address of its own', async () => {
    // The boundary is only real if the CLIENT side respects it. The server could return public
    // identity forever and the privacy property would still be lost the moment the form started
    // asking for, holding, or sending an address on the handle path.
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync('components/spaces/invite-form.tsx', 'utf8'),
    )
    const picker = /function TeamPicker\(\{[\s\S]*?\n\}\n/.exec(src)?.[0] ?? ''
    expect(picker, 'TeamPicker not found in invite-form.tsx').not.toBe('')
    // It identifies the person by id...
    expect(picker).toMatch(/inviteByProfile\(spaceId, person\.id, role\)/)
    // ...and never by address. These match an address as a VALUE (a field read, a binding, an
    // input that collects one) rather than the word, which appears legitimately in the copy that
    // points at the other form: "if they are not on Frequency yet, invite them by email below".
    expect(picker).not.toMatch(/\.email\b/)
    expect(picker).not.toMatch(/\bemail\s*[:=]/i)
    expect(picker).not.toMatch(/type="email"/)
    // createInvite takes an address. Reaching for it here is how the handle path would grow one.
    expect(picker).not.toMatch(/createInvite/)
  })
})

it('limits the history to the current Space, removes tokens and denies demoted staff', async () => {
  seedInvite({ expires_at: PAST })
  seedInvite({ id: 'other', space_id: 'elsewhere' })
  const result = await listInvitationHistory('space-1')
  expect(result).toMatchObject([{ id: 'inv-seed', role: 'editor', state: 'expired' }])
  expect(result?.[0]).not.toHaveProperty('token')
  expect(result?.[0]).not.toHaveProperty('invited_by')
  canManageMembers = false
  expect(await listInvitationHistory('space-1')).toBeNull()
})

// LIVE-4725: picking a member by handle listed their sign-in address on the team page and in the history.
describe('somebody invited by handle is named, never addressed', () => {
  const picked = { invited_profile_id: 'p-1', invitee: { display_name: 'Priya Nair', handle: 'priya-nair' } }

  it('hides the address in the pending list and in the history', async () => {
    Object.assign(seedInvite({ email: 'private@example.com' }), picked)
    const [listed] = await listInvites('space-1')
    const [past] = (await listInvitationHistory('space-1')) ?? []
    for (const row of [listed, past]) {
      expect(row).toMatchObject({ email: null, invitee: { name: 'Priya Nair', handle: 'priya-nair' } })
      expect(JSON.stringify(row)).not.toContain('private@example.com')
    }
  })

  it('hides the address in the answer to the invite itself', async () => {
    const made = await createInvite('space-1', 'private@example.com', 'editor', 'p-1')
    expect(JSON.stringify(made)).not.toContain('private@example.com')
    expect(db.invites[0].invited_profile_id).toBe('p-1')
  })

  it('does not fall back to the address when the name cannot be read', async () => {
    Object.assign(seedInvite({ email: 'private@example.com' }), { invited_profile_id: 'p-1', invitee: null })
    const [listed] = await listInvites('space-1')
    expect(listed.email).toBeNull()
    expect(inviteeLabel(listed)).toBe('Member')
  })

  it('still shows an address the owner typed', async () => {
    seedInvite({ email: 'typed@example.com' })
    const [listed] = await listInvites('space-1')
    expect(inviteeLabel(listed)).toBe('typed@example.com')
  })

  it('the browser-facing action cannot mark an invite as picked', async () => {
    const src = await import('node:fs').then((fs) => fs.readFileSync('lib/spaces/invites-actions.ts', 'utf8'))
    expect(src).toMatch(/return createInviteImpl\(spaceId, email, role\)/)
  })
})


function profileSearch() {
  const query = {
    select: (columns: string) => { expect(columns).not.toContain('email'); return query },
    eq: (field: string, value: boolean) => { expect([field, value]).toEqual(['is_active', true]); return query },
    limit: () => query,
    ilike: vi.fn(async (column: string, pattern: string) => {
      expect(['display_name', 'handle']).toContain(column)
      expect(pattern).toBe('%river%')
      return { data: [currentProfileId, 'seated', 'candidate'].map(id => ({
        id, display_name: 'River', handle: 'river', avatar_url: null,
      })) }
    }),
  }
  return query
}

it('merges name and handle results once, omitting current team and withholding results from non-managers', async () => {
  expect(await searchTeamCandidates('space-1', ' @river ')).toEqual([
    { id: 'candidate', displayName: 'River', handle: 'river', avatarUrl: null },
  ])
  canManageMembers = false
  expect(await searchTeamCandidates('space-1', 'river')).toEqual([])
})
