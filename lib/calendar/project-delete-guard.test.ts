import { describe, expect, it } from 'vitest'
import { mayDeleteProject } from './project-delete-guard'

describe('who may delete a project for good', () => {
  const plan = { ownerProfileId: 'owner', createdBy: 'starter' }
  it('lets the owner, the starter and a Space admin delete', () => {
    expect(mayDeleteProject(plan, 'owner', false)).toBe(true)
    expect(mayDeleteProject(plan, 'starter', false)).toBe(true)
    expect(mayDeleteProject(plan, 'someone', true)).toBe(true)
  })
  it('refuses any other Editor', () => {
    expect(mayDeleteProject(plan, 'teammate', false)).toBe(false)
    expect(mayDeleteProject({ ownerProfileId: null, createdBy: null }, 'teammate', false)).toBe(false)
  })
})
