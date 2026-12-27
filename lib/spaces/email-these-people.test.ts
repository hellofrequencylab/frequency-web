import { describe, expect, it } from 'vitest'
import { emailThesePeopleHref, presetSegmentKey } from '@/lib/spaces/email-these-people'

// EMAIL-146: Email these people opens the composer with the list already picked.
describe('EMAIL-146 email these people', () => {
  it('links a list to the composer', () => {
    expect(emailThesePeopleHref('cedar', 'members')).toBe('/spaces/cedar/settings/email?to=members')
    expect(emailThesePeopleHref('cedar', 'tier:abc-1')).toBe('/spaces/cedar/settings/email?to=tier%3Aabc-1')
  })
  it('refuses a key that is not a list', () => {
    expect(emailThesePeopleHref('cedar', 'everyone')).toBeNull()
    expect(emailThesePeopleHref('cedar', 'tier:../x')).toBeNull()
  })
  it('presets only a list the Space has', () => {
    expect(presetSegmentKey('tier:a', ['members', 'tier:a'])).toBe('tier:a')
    expect(presetSegmentKey('tier:b', ['members', 'tier:a'])).toBeNull()
    expect(presetSegmentKey(['members'], ['members'])).toBeNull()
  })
})
