import { describe, expect, it } from 'vitest'
import {
  audienceCountLine,
  audienceFilterForKey,
  buildAudienceEntries,
  emailAudienceHref,
  pickAudience,
  presetSavedAudience,
} from './email-audiences-core'

describe('email audiences core (EMAIL-154)', () => {
  const entries = buildAudienceEntries({
    memberSegments: [
      { key: 'members', label: 'All space members' },
      { key: 'tier:t1', label: 'Gold' },
      { key: 'circle:c1', label: 'Morning circle' },
      { key: 'event:e1', label: 'Full moon' },
      { key: 'bogus key', label: 'Nope' },
    ],
    saved: [{ id: 's1', name: 'Came twice' }],
    tags: ['Course leads', 'course leads', ' ', 'Beta'],
  })

  it('orders built in, saved, places, then tags, and drops junk and repeat tags', () => {
    expect(entries.map((e) => e.key)).toEqual(['all', 'members', 'tier:t1', 'seg:s1', 'circle:c1', 'event:e1', 'tag:Course leads', 'tag:Beta'])
    expect(entries[1]?.label).toBe('All members')
  })

  it('maps every key to the filter a send resolves, and nothing else', () => {
    expect(audienceFilterForKey('all')).toEqual({ tag: null })
    expect(audienceFilterForKey('circle:c1')).toEqual({ tag: null, memberSegment: 'circle:c1' })
    expect(audienceFilterForKey('seg:s1')).toEqual({ tag: null, segmentId: 's1' })
    expect(audienceFilterForKey('tag:Beta')).toEqual({ tag: 'Beta' })
    expect(audienceFilterForKey('journey:j1')).toBeNull()
    expect(audienceFilterForKey('tag: ')).toBeNull()
  })

  it('picks the listed key or falls back to the first list', () => {
    expect(pickAudience(entries, 'seg:s1')?.key).toBe('seg:s1')
    expect(pickAudience(entries, 'seg:other')?.key).toBe('all')
    expect(pickAudience([], 'all')).toBeNull()
  })

  it('presets only a saved audience or tag this Space has', () => {
    expect(presetSavedAudience('seg:s1', [{ id: 's1' }], [])).toEqual({ tag: null, segmentId: 's1' })
    expect(presetSavedAudience('seg:forged', [{ id: 's1' }], [])).toBeNull()
    expect(presetSavedAudience('tag:Beta', [], ['Beta'])).toEqual({ tag: 'Beta' })
    expect(presetSavedAudience('tag:Other', [], ['Beta'])).toBeNull()
    expect(presetSavedAudience('members', [], [])).toBeNull()
    expect(emailAudienceHref('my space', 'tag:Beta')).toBe('/spaces/my%20space/settings/email?to=tag%3ABeta')
  })

  it('says the count plainly', () => {
    expect(audienceCountLine(0)).toBe('Nobody gets it today')
    expect(audienceCountLine(1)).toBe('1 person gets it today')
    expect(audienceCountLine(1320)).toBe('1,320 people get it today')
  })
})

describe('audienceRuleLines (EMAIL-179)', () => {
  it('reads a saved audience as People, then and', async () => {
    const { audienceRuleLines } = await import('./email-audiences-core')
    const lines = audienceRuleLines({ memberSegment: 'circle:abc', tag: 'Course leads', consent: 'subscribed' }, (k) => (k === 'circle:abc' ? 'House circle' : null))
    expect(lines).toEqual([
      { lead: 'People in', value: 'House circle' },
      { lead: 'and tagged', value: 'Course leads' },
      { lead: 'and who', value: 'said yes to email' },
    ])
  })
  it('has no rules for an empty filter', async () => {
    const { audienceRuleLines } = await import('./email-audiences-core')
    expect(audienceRuleLines({}, () => null)).toEqual([])
  })
})

describe('personInitials (EMAIL-179)', () => {
  it('uses first and last name, else the address', async () => {
    const { personInitials } = await import('./email-audiences-core')
    expect(personInitials('Sam Lee Park', 's@x.co')).toBe('SP')
    expect(personInitials(null, 'robin@x.co')).toBe('RO')
  })
})

describe('Audiences in the Email app (EMAIL-195)', () => {
  it('addresses one list, and duplicates only lists a rule can say', async () => {
    const { audienceAppHref, duplicateRulesFor } = await import('./email-audiences-core')
    expect(audienceAppHref('hq')).toBe('/spaces/hq/email/audiences')
    expect(audienceAppHref('hq', 'seg:abc')).toBe('/spaces/hq/email/audiences?aud=seg%3Aabc')
    expect(duplicateRulesFor('tag:VIP')).toEqual([{ kind: 'tag', value: 'VIP' }])
    expect(duplicateRulesFor('circle:c1')).toEqual([{ kind: 'circle', value: 'circle:c1' }])
    expect(duplicateRulesFor('tier:t1')).toEqual([{ kind: 'membership', value: 'tier:t1' }])
    expect(duplicateRulesFor('all')).toBeNull()
  })
})

describe('a very large audience (EMAIL-223)', () => {
  it('says how many days it would take, only when it is more than a day', async () => {
    const { bigAudienceNote, smallerAudiences } = await import('./email-audiences-core')
    expect(bigAudienceNote('all', 400, 500)).toBeNull()
    expect(bigAudienceNote('all', 1320, 500)).toEqual({ lead: 'This is everyone you have ever met.', rest: 'Your plan sends up to 500 a day, so this would take 3 days, people you know best first. A smaller group usually gets more replies.' })
    expect(bigAudienceNote('members', 1320, 500, true)?.rest).toBe('Your plan sends up to 500 a day, so this would take 3 days.')
    const entries = [{ key: 'all', label: 'Everyone', eligible: 1320 }, { key: 'a', label: 'A', eligible: 214 }, { key: 'b', label: 'B', eligible: 0 }, { key: 'c', label: 'C', eligible: 402 }, { key: 'd', label: 'D', eligible: null }]
    expect(smallerAudiences(entries, 'all', 1320).map((e) => e.key)).toEqual(['c', 'a'])
  })
})
