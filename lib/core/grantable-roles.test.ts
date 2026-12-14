import { describe, expect, it } from 'vitest'
import { GRANTABLE_COMMUNITY_ROLES, isGrantableCommunityRole, ROLE_HIERARCHY } from './roles'

// LIVE-3820: the community pickers offered 'admin', which saved a dead label and looked like
// an admin grant. Admin is a staff role (team_members + web_role), so the ladder stops at mentor.
describe('grantable community roles', () => {
  it('never offers admin or janitor', () => {
    expect(GRANTABLE_COMMUNITY_ROLES).not.toContain('admin')
    expect(GRANTABLE_COMMUNITY_ROLES).not.toContain('janitor')
    expect(isGrantableCommunityRole('admin')).toBe(false)
    expect(isGrantableCommunityRole('janitor')).toBe(false)
  })

  it('offers every rung below admin, in ladder order', () => {
    expect([...GRANTABLE_COMMUNITY_ROLES]).toEqual(ROLE_HIERARCHY.slice(0, ROLE_HIERARCHY.indexOf('admin')))
    expect(isGrantableCommunityRole('mentor')).toBe(true)
    expect(isGrantableCommunityRole(null)).toBe(false)
  })
})
