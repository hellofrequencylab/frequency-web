import { describe, expect, it } from 'vitest'
import { detailText } from './audit-table'

describe('audit detail', () => {
  it('reads in words, with ids shortened', () => {
    expect(detailText({ profileId: 'fd8d0f80-a4ee-4b56-b7bb-3829537df0be', new_role: 'host', tags: ['a', 'b'], force: true, note: null }))
      .toBe('profile id: fd8d0f80 · new role: host · tags: a, b · force: yes · note: none')
    expect(detailText({ from: { role: 'crew' }, list: [] })).toBe('from: role crew · list: none')
  })
})
