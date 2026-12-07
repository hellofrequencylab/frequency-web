import { beforeEach, describe, expect, it, vi } from 'vitest'

// 2026-12-07: a janitor with the CyberUnicorn console open was told "Only Frequency staff can program
// tags." The console gate also fails when the sign-in behind the open page ran out, or when a "view as"
// preview strips the staff axis. consoleStaffRefusal names which one happened.

let caller: { id: string; webRole: string } | null = null
let realWebRole = 'none'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/auth', () => ({
  getCallerProfile: async () => caller,
  getRealCallerWebRole: async () => realWebRole,
}))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async () => null }))
vi.mock('@/lib/spaces/membership', () => ({ getSpaceMembership: async () => null }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({}) }))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: () => false }))
vi.mock('@/lib/member-cards/store', () => ({ isCrewMember: async () => false }))

const { consoleStaffGate, consoleStaffRefusal } = await import('./store')

beforeEach(() => {
  caller = null
  realWebRole = 'none'
})

describe('consoleStaffRefusal', () => {
  it('says the sign-in ran out when the action arrives with no viewer', async () => {
    expect(await consoleStaffGate()).toBeNull()
    expect(await consoleStaffRefusal('program tags')).toMatch(/sign-in ran out/)
  })

  it('names the view-as preview when real staff is previewing as someone else', async () => {
    caller = { id: 'd', webRole: 'none' }
    realWebRole = 'janitor'
    expect(await consoleStaffGate()).toBeNull()
    const msg = await consoleStaffRefusal('program tags')
    expect(msg).toMatch(/view as/)
    expect(msg).not.toMatch(/^Only Frequency staff/)
  })

  it('keeps the plain staff-only line for a member', async () => {
    caller = { id: 'm', webRole: 'none' }
    expect(await consoleStaffRefusal('program tags')).toBe('Only Frequency staff can program tags.')
  })

  it('lets real staff through the gate', async () => {
    caller = { id: 'd', webRole: 'janitor' }
    realWebRole = 'janitor'
    expect(await consoleStaffGate()).toEqual({ callerId: 'd' })
  })
})
