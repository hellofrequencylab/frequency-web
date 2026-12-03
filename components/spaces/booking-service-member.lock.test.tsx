import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('@/lib/spaces/booking-actions', () => ({
  listOpenSlotsForService: vi.fn(() => new Promise(() => {})),
  listGuestOpenSlotsAction: vi.fn(() => new Promise(() => {})),
}))

import { BookingServiceMember } from './booking-service-member'
import type { ServiceType } from '@/lib/spaces/booking'

// LIVE-3027: the /walkthrough page shows ONE service. Locked, the card has no way back to a service list, and the
// person named first under "With" (Daniel) is the one picked.
const walkthrough = {
  id: 'svc-walk',
  name: 'Frequency walkthrough',
  durationMinutes: 10,
  description: null,
  location: null,
  questions: [],
  reps: [
    { id: 'rep-daniel', name: 'Daniel Tyack' },
    { id: 'rep-feargal', name: 'Feargal' },
  ],
} as unknown as ServiceType

function render(props: { lockService?: boolean; initialHostName?: string | null }) {
  return renderToStaticMarkup(
    <BookingServiceMember spaceId="space-1" services={[walkthrough]} timezone="America/Los_Angeles" initialServiceId="svc-walk" {...props} />,
  )
}

describe('BookingServiceMember single-service lock (LIVE-3027)', () => {
  it('hides the way back to the service list when locked', () => {
    expect(render({})).toContain('All services')
    expect(render({ lockService: true })).not.toContain('All services')
  })

  it('picks the named person first under With', () => {
    const pressed = (html: string) => [...html.matchAll(/<button[^>]*aria-pressed="true"[^>]*>([\s\S]*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''))
    expect(pressed(render({ lockService: true }))).toEqual(['Any available'])
    expect(pressed(render({ lockService: true, initialHostName: 'Daniel Tyack' }))).toEqual(['Daniel Tyack'])
    expect(render({ lockService: true, initialHostName: 'Daniel Tyack' })).toContain('Feargal')
  })
})
