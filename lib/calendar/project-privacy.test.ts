import { describe, expect, it } from 'vitest'
import { maySetProjectVisibility, privateProjectNotice, projectVisibility, seesPrivateAsAdmin } from './project-privacy'

describe('project privacy', () => {
  it('reads anything but "private" as a Team project', () => {
    expect(projectVisibility('private')).toBe('private')
    expect(projectVisibility('team')).toBe('team')
    expect(projectVisibility(null)).toBe('team')
    expect(projectVisibility('secret')).toBe('team')
  })

  it('offers the switch to an Admin and to the owner, and to no other Editor', () => {
    expect(maySetProjectVisibility({ isAdmin: true, viewerId: 'a', ownerId: 'b' })).toBe(true)
    expect(maySetProjectVisibility({ isAdmin: false, viewerId: 'a', ownerId: 'a' })).toBe(true)
    expect(maySetProjectVisibility({ isAdmin: false, viewerId: 'a', ownerId: 'b' })).toBe(false)
    expect(maySetProjectVisibility({ isAdmin: false, viewerId: null, ownerId: null })).toBe(false)
  })

  it('says "as an Admin" only when the Admin seat is the one reason they read it', () => {
    const base = { visibility: 'private' as const, isAdmin: true, viewerId: 'a', ownerId: 'b', memberIds: [] as string[] }
    expect(seesPrivateAsAdmin(base)).toBe(true)
    expect(seesPrivateAsAdmin({ ...base, ownerId: 'a' })).toBe(false)
    expect(seesPrivateAsAdmin({ ...base, memberIds: ['a'] })).toBe(false)
    expect(seesPrivateAsAdmin({ ...base, visibility: 'team' })).toBe(false)
    expect(seesPrivateAsAdmin({ ...base, isAdmin: false })).toBe(false)
  })

  it('names who to ask', () => {
    expect(privateProjectNotice('Emily')).toBe('This project is private. Ask Emily or a Space Admin to add you.')
    expect(privateProjectNotice(null)).toBe('This project is private. Ask a Space Admin to add you.')
  })
})
