import { describe, expect, it } from 'vitest'
import { isInTriage } from './plans'
import { mayTriage, triageTabLabel } from './triage'

describe('Triage', () => {
  it('holds a Feature request until it is accepted, and nothing else', () => {
    expect(isInTriage({ targetKind: 'feature', acceptedAt: null })).toBe(true)
    expect(isInTriage({ targetKind: 'feature', acceptedAt: '2026-12-15T00:00:00Z' })).toBe(false)
    expect(isInTriage({ targetKind: 'general', acceptedAt: null })).toBe(false)
  })
  it('is worked by Admins and Editors, never a Collaborator', () => {
    expect(mayTriage('admin', false)).toBe(true)
    expect(mayTriage('editor', false)).toBe(true)
    expect(mayTriage(null, true)).toBe(true)
    expect(mayTriage('viewer', false)).toBe(false)
    expect(mayTriage('moderator', false)).toBe(false)
    expect(mayTriage(null, false)).toBe(false)
  })
  it('counts on the tab only when something waits', () => {
    expect(triageTabLabel(0)).toBe('Triage')
    expect(triageTabLabel(3)).toBe('Triage · 3')
  })
})
