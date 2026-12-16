import { describe, expect, it } from 'vitest'
import { mergeWhoHits, whoTerm } from './who-search'

describe('whoTerm', () => {
  it('drops the @, lower-cases and strips filter grammar', () => {
    expect(whoTerm('@Toni')).toBe('toni')
    expect(whoTerm(' to(ni),"x" ')).toBe('to ni x')
    expect(whoTerm('100%_')).toBe('100')
  })
  it('waits for two characters', () => {
    expect(whoTerm('@t')).toBeNull()
    expect(whoTerm('  ')).toBeNull()
  })
})

describe('mergeWhoHits', () => {
  const profiles = [
    { id: 'a', handle: 'antonia', name: 'Antonia Reyes', avatarUrl: null, email: 'ant@x.com' },
    { id: 'b', handle: 'toni', name: 'Toni Park', avatarUrl: null, email: 'toni@x.com' },
    { id: 'c', handle: null, name: 'No Handle', avatarUrl: null, email: null },
  ]
  it('puts the exact handle first, posts @handle, marks teammates, skips handle-less rows', () => {
    const out = mergeWhoHits({ term: 'toni', profiles, pending: [], teamIds: new Set(['b']) })
    expect(out.map((o) => o.value)).toEqual(['@toni', '@antonia'])
    expect(out[0]).toMatchObject({ name: 'Toni Park', hint: '@toni · toni@x.com', onTeam: true })
  })
  it('offers a contact with no account by email, below a closer account match, and never twice', () => {
    const out = mergeWhoHits({
      term: 'toni',
      profiles,
      pending: [{ email: 'toni@x.com', name: null }, { email: 'Toni.L@y.com', name: 'Toni L' }],
      teamIds: new Set(),
    })
    expect(out.map((o) => o.value)).toEqual(['@toni', 'toni.l@y.com', '@antonia'])
    expect(out[1].hint).toBe('toni.l@y.com · No account yet')
  })
})
