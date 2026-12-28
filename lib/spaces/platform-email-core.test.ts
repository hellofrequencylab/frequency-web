import { describe, expect, it } from 'vitest'
import { platformListLabel, platformReviewLists } from './platform-email-core'

const options = [
  { key: 'members', label: 'All members (not unsubscribed)' },
  { key: 'quiet_30', label: 'Quiet 30 days' },
  { key: 'site_signups', label: 'Site sign-ups only' },
]

describe('platform emails in the Email app (EMAIL-200)', () => {
  it('never offers the quiet lists, which only the daily trigger sends', () => {
    expect(platformReviewLists(options).map((o) => o.key)).toEqual(['members', 'site_signups'])
  })
  it('names a stored list, a hand-picked set, or nothing', () => {
    expect(platformListLabel('members', options)).toBe('All members (not unsubscribed)')
    expect(platformListLabel('profiles:a,b,c', options)).toBe('3 people picked by hand')
    expect(platformListLabel('contact:a', options)).toBe('One person picked by hand')
    expect(platformListLabel(null, options)).toBe('No list picked yet')
    expect(platformListLabel('gone_list', options)).toBe('A list that is no longer offered')
  })
})
