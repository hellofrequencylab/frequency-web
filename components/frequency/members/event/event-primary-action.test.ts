import { describe, expect, it } from 'vitest'
import { fqEventPrimaryAction } from './event-header'

const base = {
  cancelled: false, ended: false, ticketsMode: false, ownsTicket: false, soldOut: false,
  going: false, requested: false, needsApproval: false, waitlisted: false, full: false,
}
const label = (over: Partial<typeof base>) => fqEventPrimaryAction({ ...base, ...over })?.label

describe('the event header button on an event the host approves (LIVE-4707)', () => {
  it('asks first, even when the event is full', () => {
    expect(label({ needsApproval: true })).toBe('Request to join')
    expect(label({ needsApproval: true, full: true })).toBe('Request to join')
  })
  it('never says you are going while the host is deciding', () => {
    expect(label({ needsApproval: true, requested: true, full: true })).toBe('Request sent')
  })
  it('keeps the other answers', () => {
    expect(label({ needsApproval: true, going: true })).toBe("You're going")
    expect(label({ needsApproval: true, waitlisted: true, full: true })).toBe('On the waitlist')
    expect(label({ full: true })).toBe('Join waitlist')
    expect(label({})).toBe('RSVP')
  })
})
