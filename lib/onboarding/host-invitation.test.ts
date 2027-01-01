import { it, expect } from 'vitest'
import { parseFunnelContext } from './funnel-context'
import { icsEventInstants } from '@/lib/events/ics'
import { gatheringHref, tasterWindow, TASTER_START, TASTER_ZONE } from './host-invitation'

it('makes one fixed event link, carrying only approved location and attribution fields', () => {
  expect(gatheringHref(parseFunnelContext({}))).toBe('/post-your-event')
  const ctx = parseFunnelContext({ region: 'inland-north', area: 'temecula', utm_source: 'flowweb',
    utm_content: 'draft-7', utm_campaign: 'a@b.org', next: '/elsewhere', email: 'a@b.org' })
  const href = gatheringHref(ctx)
  expect(href).toContain('/post-your-event?')
  expect(href).toContain('area=temecula')
  expect(href).toContain('utm_source=flowweb')
  expect(href).toContain('utm_content=draft-7')
  expect(href).not.toMatch(/next=|email=|%40|utm_campaign=/)
})

it('opens the January preview only up to 10 AM Pacific', () => {
  expect(tasterWindow(Date.parse('2027-01-01T07:59:59Z'))).toBe(false)
  expect(tasterWindow(Date.parse('2027-01-19T17:59:59Z'))).toBe(true)
  expect(tasterWindow(Date.parse('2027-01-19T18:00:00Z'))).toBe(false)
})

it('matches the 10 AM LA listing and expires when the calendar event begins', () => {
  expect(TASTER_START).toBe('2027-01-19T10:00:00Z')
  expect(TASTER_ZONE).toBe('America/Los_Angeles')
  const { start, end } = icsEventInstants(TASTER_START, '2027-01-19T10:45:00Z', TASTER_ZONE)
  expect(start.toISOString()).toBe('2027-01-19T18:00:00.000Z')
  expect(end.toISOString()).toBe('2027-01-19T18:45:00.000Z')
  expect(tasterWindow(Date.parse(TASTER_START))).toBe(true)
  expect(tasterWindow(start.getTime() - 1)).toBe(true)
  expect(tasterWindow(start.getTime())).toBe(false)
})
