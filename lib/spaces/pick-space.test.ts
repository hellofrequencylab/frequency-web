import { describe, expect, it } from 'vitest'
import { pickSpaceHref, readPickSpace } from './pick-space'

describe('pick the Space a purchase is for (SCAN-1638)', () => {
  it('carries the page in the query', () => {
    expect(pickSpaceHref('/settings/billing?plan=business&period=year')).toBe(
      '/spaces/operating?then=%2Fsettings%2Fbilling%3Fplan%3Dbusiness%26period%3Dyear',
    )
  })
  it('names what is being bought', () => {
    expect(readPickSpace('/settings/billing?plan=business&period=year')?.label).toBe('your Business Founding Year')
    expect(readPickSpace('/settings/billing?plan=collective&period=year')?.label).toBe('your Collective Founding Year')
    expect(readPickSpace('/settings/billing?addon=collective_space')?.label).toBe('another partner Space')
    expect(readPickSpace('/settings/billing?plan=network')?.label).toBe('your Network')
    expect(readPickSpace('/manage/layout')?.label).toBe('your custom domain')
    expect(readPickSpace('/settings/billing/verify')?.label).toBe('Non Profit verification')
  })
  it('ignores anything off the allow list', () => {
    expect(readPickSpace(undefined)).toBeNull()
    expect(readPickSpace('//evil.example')).toBeNull()
    expect(readPickSpace('/settings/danger')).toBeNull()
    expect(readPickSpace(['/manage/layout'])).toBeNull()
  })
})
