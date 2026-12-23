// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import type { ServiceType } from '@/lib/spaces/booking'
import { BookingServiceTypesForm } from './booking-service-types-form'

const save = vi.hoisted(() => vi.fn(async () => ({ data: undefined })))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/lib/spaces/booking-actions', () => ({ setSpaceServiceTypes: save }))

describe('service id after a server refresh', () => {
  it('offers the new share link immediately and keeps the same service on the next save', async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    const draw = (services: ServiceType[]) => flushSync(() => {
      root.render(<BookingServiceTypesForm spaceId="s" slug="studio" initialServices={services} />)
    })
    try {
      draw([])
      const add = [...host.querySelectorAll('button')].find(button => button.textContent.includes('Add a service'))!
      flushSync(() => add.click())
      expect(host.querySelector('input[placeholder="30 minute session"]')).toBeTruthy()

      draw([{
        id: 'saved-id', name: 'Session', durationMinutes: 30, priceCents: null, description: null,
        active: true, questions: [], sortOrder: 0, productId: null, location: null,
        minNoticeMinutes: null, bookingWindowDays: null,
      } as ServiceType])
      expect(host.querySelector('[aria-label="Copy a link to book this service"]')).toBeTruthy()
      host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await vi.waitFor(() => expect(save).toHaveBeenCalledWith('s', [expect.objectContaining({ id: 'saved-id', name: 'Session' })]))
    } finally {
      root.unmount()
      host.remove()
    }
  })
})
