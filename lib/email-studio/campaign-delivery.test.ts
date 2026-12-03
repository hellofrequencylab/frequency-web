import { describe, expect, it } from 'vitest'
import { deliveryStateFromEvents, groupEventsByEmail, tallyDelivery } from './campaign-delivery'

describe('one delivery truth', () => {
  it('reads a person with no event as not sent, and takes the strongest event', () => {
    expect(deliveryStateFromEvents([])).toBe('held')
    expect(deliveryStateFromEvents(['sent', 'delivered'])).toBe('delivered')
    expect(deliveryStateFromEvents(['sent', 'delivered', 'opened', 'clicked'])).toBe('clicked')
    expect(deliveryStateFromEvents(['sent', 'delivered', 'opened', 'complained'])).toBe('complained')
    expect(deliveryStateFromEvents(['failed'])).toBe('failed')
  })

  it('counts people, not events, and counts the never-sent as held', () => {
    const events = groupEventsByEmail([
      { email: 'A@x.com', event_type: 'sent' },
      { email: 'a@x.com', event_type: 'delivered' },
      { email: 'a@x.com', event_type: 'opened' },
      { email: 'a@x.com', event_type: 'opened' },
      { email: 'b@x.com', event_type: 'sent' },
      { email: 'b@x.com', event_type: 'delivered' },
      { email: 'b@x.com', event_type: 'clicked' },
      { email: 'c@x.com', event_type: 'failed' },
    ])
    expect(tallyDelivery(['a@x.com', 'b@x.com', 'c@x.com', 'd@x.com'], events)).toEqual({
      recipients: 4,
      sent: 3,
      delivered: 2,
      opened: 2,
      clicked: 1,
      problems: 1,
      held: 1,
    })
  })
})
