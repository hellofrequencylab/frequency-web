import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SANDBOX_FAKE_CONTACTS, SANDBOX_SAMPLES, sandboxEventTimes } from './sandbox-fakes'
import { isReservedTestAddress } from './sandbox'

// LIVE-3783. The sandbox is seeded with made-up people only, and nothing in it can reach a real inbox.

describe('sandbox fakes', () => {
  it('seeds ten distinct people, every one on a reserved test domain', () => {
    expect(SANDBOX_FAKE_CONTACTS).toHaveLength(10)
    expect(new Set(SANDBOX_FAKE_CONTACTS.map((c) => c.email)).size).toBe(10)
    for (const c of SANDBOX_FAKE_CONTACTS) expect(isReservedTestAddress(c.email)).toBe(true)
  })

  it('the series repeats weekly and the practice words say they are practice', () => {
    expect(SANDBOX_SAMPLES.series.rule).toBe('FREQ=WEEKLY;BYDAY=TU')
    expect(SANDBOX_SAMPLES.ticket.subject).toMatch(/Sandbox/)
    expect(SANDBOX_SAMPLES.conversation.body).toMatch(/practice/i)
  })

  it('both events start in the future, last 90 minutes, and the series falls on a Tuesday evening Pacific', () => {
    const now = new Date('2026-12-14T18:00:00Z')
    const t = sandboxEventTimes(now)
    for (const span of [t.event, t.series]) {
      expect(Date.parse(span.startsAt)).toBeGreaterThan(now.getTime())
      expect(Date.parse(span.endsAt) - Date.parse(span.startsAt)).toBe(90 * 60_000)
    }
    const series = new Date(t.series.startsAt)
    expect(series.getUTCDay()).toBe(3)
    expect(series.getUTCHours()).toBe(3)
  })

  it('the two import sample files carry only reserved test addresses', () => {
    for (const name of ['sample-contacts-clean.csv', 'sample-contacts-messy.csv']) {
      const csv = readFileSync(join(process.cwd(), 'public', 'team-onboarding', name), 'utf8')
      const emails = csv.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]+/g) ?? []
      expect(emails.length).toBeGreaterThan(5)
      for (const e of emails) expect(isReservedTestAddress(e)).toBe(true)
    }
  })
})
