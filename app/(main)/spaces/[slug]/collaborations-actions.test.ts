import { beforeEach, describe, expect, it, vi } from 'vitest'
import { acceptCollaboration, declineCollaboration, requestCollaborationBySlug, revokeCollaboration } from './collaborations-actions'

const host = 'sample-studio'
const guest = 'sample-studio-west'
let actor: string
let row: Record<string, string> | null
let paused: string | undefined
let duringMeter: (() => void) | undefined
const owners = new Map<string, string[]>()
const cancel = vi.fn()
const notice = vi.fn()
vi.mock('@/lib/collective/notices', () => ({ scheduleCollaboratorNotice: (...args: unknown[]) => notice(...args) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => actor }))
vi.mock('@/lib/spaces/store', () => ({
  getSpaceById: async (id: string) => ({ id, slug: id, status: paused === id ? 'suspended' : 'active' }),
  getVisibleSpaceBySlug: async (id: string) => id === guest ? { id } : null,
}))
vi.mock('@/lib/spaces/collaborations', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/spaces/collaborations')>(),
  loadCollaboration: async (id: string) => row?.id === id ? { ...row } : null,
  listSpaceCollaborationApprovers: async (id: string) => owners.get(id) ?? [],
}))
vi.mock('@/lib/spaces/function-access', () => ({ spaceCanHostCollaborators: async () => true }))
vi.mock('@/lib/spaces/collaborator-host-gate', () => ({ collaboratorHostRefusal: async () => 'Unavailable' }))
vi.mock('@/lib/spaces/venue-holds', () => ({ cancelOpenHoldsBetween: (...args: unknown[]) => cancel(...args) }))
vi.mock('@/lib/spaces/counted-meters', () => ({
  checkHostedCollaboratorMeter: async () => { duringMeter?.(); return { ok: true } },
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: (table: string) => {
    expect(table).toBe('space_collaborations')
    const filters: Record<string, string> = {}
    let patch: Record<string, string>
    let incoming: Record<string, string> | undefined
    const builder = {
      insert(rows: Record<string, string>[]) { incoming = rows[0]; return builder },
      update(next: Record<string, string>) { patch = next; return builder },
      eq(key: string, value: string) { filters[key] = value; return builder },
      select: () => builder,
      async maybeSingle() {
        if (incoming) row = { id: 'local', ...incoming }
        else if (row && Object.entries(filters).every(([field, value]) => row?.[field] === value)) Object.assign(row, patch)
        else return { data: null, error: null }
        return { data: { id: row.id }, error: null }
      },
    }
    return builder
  } }),
}))

beforeEach(() => {
  actor = 'owner-a'
  owners.set(host, ['owner-a'])
  owners.set(guest, ['owner-b', 'local-member'])
  paused = undefined
  duringMeter = undefined
  row = null
  cancel.mockReset()
  notice.mockReset()
})
describe('independent Space collaboration', () => {
  it('requires approval from the other Space, then revokes open holds once across two tabs', async () => {
    expect(await requestCollaborationBySlug(host, guest)).not.toHaveProperty('error')
    expect(row?.status).toBe('pending')
    expect(await acceptCollaboration('local')).toHaveProperty('error')
    actor = 'owner-b'
    expect(await acceptCollaboration('local')).not.toHaveProperty('error')
    expect(row?.status).toBe('accepted')
    expect(await declineCollaboration('local')).toHaveProperty('error')
    actor = 'owner-a'
    const results = await Promise.all([revokeCollaboration('local'), revokeCollaboration('local')])
    expect(results.filter(result => 'data' in result)).toHaveLength(1)
    expect(row?.status).toBe('revoked')
    expect(cancel).toHaveBeenCalledExactlyOnceWith(host, guest, 'owner-a')
    expect(owners.get(guest)).not.toContain('owner-a')
    expect(notice.mock.calls.map(([n]) => [n.toId, n.actorId, n.answer, n.was])).toEqual([
      [guest, 'owner-a', 'request', 'none'], [host, 'owner-b', 'accepted', 'pending'], [guest, 'owner-a', 'revoked', 'accepted'],
    ])
  })
  it('rejects a suspended Space and a manager removed during the host plan check', async () => {
    await requestCollaborationBySlug(host, guest)
    actor = 'local-member'
    paused = guest
    expect(await acceptCollaboration('local')).toHaveProperty('error')
    paused = undefined
    duringMeter = () => { owners.set(guest, ['owner-b']) }
    expect(await acceptCollaboration('local')).toHaveProperty('error')
    expect(await revokeCollaboration('local')).toHaveProperty('error')
    expect(row?.status).toBe('pending')
    actor = 'owner-b'
    expect(await declineCollaboration('local')).not.toHaveProperty('error')
    expect(row?.status).toBe('declined')
    expect(cancel).not.toHaveBeenCalled()
  })
})
