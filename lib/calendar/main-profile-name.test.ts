import { describe, expect, it } from 'vitest'
import { mainProfileNames, type ProfileNameRow } from './main-profile-name'

const row = (id: string, name: string | null, auth: string | null, at: string | null): ProfileNameRow => ({
  id,
  display_name: name,
  auth_user_id: auth,
  created_at: at,
})

describe('mainProfileNames', () => {
  const rows = [
    row('main', 'Daniel Tyack', 'u1', '2025-01-01T00:00:00Z'),
    row('possum', 'Awesome Possum', 'u1', '2026-03-01T00:00:00Z'),
    row('dana', 'Dana Reyes', 'u2', '2025-05-01T00:00:00Z'),
  ]
  it("prints the earliest profile's name for a second profile on the same sign-in", () => {
    expect(mainProfileNames(['possum'], rows).get('possum')).toBe('Daniel Tyack')
  })
  it('leaves a person with one profile as they are', () => {
    expect(mainProfileNames(['dana', 'main'], rows)).toEqual(new Map([['dana', 'Dana Reyes'], ['main', 'Daniel Tyack']]))
  })
  it('falls back to its own name when the main profile has none, or there is no sign-in to link by', () => {
    const r = [row('a', null, 'u3', '2025-01-01'), row('b', 'Bee', 'u3', '2026-01-01'), row('c', 'Cee', null, null)]
    expect(mainProfileNames(['b', 'c'], r)).toEqual(new Map([['b', 'Bee'], ['c', 'Cee']]))
  })
  it('takes a dated row over an undated one, and the lower id on a tie', () => {
    const r = [row('z', 'Undated', 'u4', null), row('y', 'Later', 'u4', '2026-02-01'), row('x', 'Tie', 'u4', '2026-02-01')]
    expect(mainProfileNames(['z'], r).get('z')).toBe('Tie')
  })
  it('leaves out an id it was given no row for', () => {
    expect(mainProfileNames(['ghost'], rows).size).toBe(0)
  })
})
