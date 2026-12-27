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
