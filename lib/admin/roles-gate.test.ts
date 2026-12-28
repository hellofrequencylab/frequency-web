import { beforeEach, describe, expect, it, vi } from 'vitest'

const staffMember = vi.fn()
const readOverrides = vi.fn()
vi.mock('@/lib/staff', () => ({ getStaffMember: () => staffMember() }))
vi.mock('@/lib/permissions', () => ({ readCapabilityOverrides: () => readOverrides() }))

import { callerMayWriteRoles, decideRolesWrite } from './roles-gate'

describe('SEC-080 a Site Admin follows the Roles grid', () => {
  beforeEach(() => {
    staffMember.mockReset()
    readOverrides.mockReset()
  })

  it('SEC-080 refuses a Site Admin the grid denies roles', () => {
    expect(decideRolesWrite({ webRole: 'admin', staffRole: null, overrides: { admin: { roles: 'none' } } })).toBe(false)
    expect(decideRolesWrite({ webRole: 'admin', staffRole: 'admin', overrides: { admin: { roles: 'read' } } })).toBe(false)
  })

  it('SEC-080 lets a Site Admin through on the default grid', () => {
    expect(decideRolesWrite({ webRole: 'admin', staffRole: null, overrides: {} })).toBe(true)
  })

  it('SEC-080 refuses when the grid cannot be read', () => {
    expect(decideRolesWrite({ webRole: 'admin', staffRole: 'admin', overrides: null })).toBe(false)
  })

  it('SEC-080 keeps the Janitor and a team Owner unconditional', () => {
    expect(decideRolesWrite({ webRole: 'janitor', staffRole: null, overrides: null })).toBe(true)
    expect(decideRolesWrite({ webRole: 'none', staffRole: 'owner', overrides: null })).toBe(true)
  })

  it('SEC-080 gives a plain member nothing', () => {
    expect(decideRolesWrite({ webRole: 'none', staffRole: null, overrides: {} })).toBe(false)
  })

  it('SEC-080 reads the live grid for a Site Admin and refuses on a read error', async () => {
    staffMember.mockResolvedValue(null)
    readOverrides.mockResolvedValue({ admin: { roles: 'none' } })
    expect(await callerMayWriteRoles({ webRole: 'admin' })).toBe(false)
    readOverrides.mockRejectedValue(new Error('down'))
    expect(await callerMayWriteRoles({ webRole: 'admin' })).toBe(false)
    readOverrides.mockResolvedValue({})
    expect(await callerMayWriteRoles({ webRole: 'admin' })).toBe(true)
  })
})
