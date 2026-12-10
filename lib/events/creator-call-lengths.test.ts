import { describe, expect, it } from 'vitest'
import {
  CREATOR_CALL_SERVICE_ID,
  WALKTHROUGH_OPTIONS,
  WALKTHROUGH_SERVICE_IDS,
  walkthroughOption,
  walkthroughOptionForService,
  walkthroughServiceId,
} from './creator-call'

// BOOK-033: the walkthrough is advertised at 15 minutes; a toggle opens 30 and 90 minute lengths.
describe('walkthrough lengths', () => {
  it('defaults to the advertised 15 minutes', () => {
    expect(WALKTHROUGH_OPTIONS[0].minutes).toBe(15)
    expect(WALKTHROUGH_OPTIONS[0].serviceId).toBe(CREATOR_CALL_SERVICE_ID)
    expect(walkthroughOption(undefined).minutes).toBe(15)
    expect(walkthroughOption('45').minutes).toBe(15)
    expect(walkthroughOption(['90']).minutes).toBe(90)
    expect(walkthroughOption('30').label).toBe('30 Minute Walkthrough')
  })

  it('gives every length its own service and its own words', () => {
    expect(new Set(WALKTHROUGH_SERVICE_IDS).size).toBe(3)
    expect(new Set(WALKTHROUGH_OPTIONS.map((o) => o.title)).size).toBe(3)
    expect(new Set(WALKTHROUGH_OPTIONS.map((o) => o.lede)).size).toBe(3)
    for (const o of WALKTHROUGH_OPTIONS) {
      expect(o.title).toContain(String(o.minutes))
      expect(o.cover).toHaveLength(3)
      expect(`${o.title} ${o.lede} ${o.cover.join(' ')}`).not.toMatch(/[–—$]|call with Daniel/)
    }
  })

  it('treats every length as the walkthrough for follow-on rules', () => {
    for (const id of WALKTHROUGH_SERVICE_IDS) expect(walkthroughServiceId(id)).toBe(CREATOR_CALL_SERVICE_ID)
    expect(walkthroughServiceId('other-service')).toBe('other-service')
    expect(walkthroughServiceId(null)).toBeNull()
    expect(walkthroughServiceId(42)).toBeNull()
    expect(walkthroughOptionForService(WALKTHROUGH_SERVICE_IDS[2])?.minutes).toBe(90)
    expect(walkthroughOptionForService('other')).toBeNull()
  })
})
