// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ push: vi.fn(), create: vi.fn(), spark: vi.fn() }))
vi.mock('next/navigation', () => ({
  usePathname: () => '/events/new',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: h.push, refresh: vi.fn(), back: vi.fn() }),
}))
vi.mock('@/app/(main)/events/actions', () => ({ createEvent: h.create, updateEvent: vi.fn() }))
vi.mock('./actions', () => ({ createEvent: h.create, updateEvent: vi.fn() }))
vi.mock('./create-actions', () => ({ sparkEventAction: h.spark }))
vi.mock('./scan/actions', () => ({ scanPoster: vi.fn(), saveDraft: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }) }))

// The place picker's map needs WebGL, which the test browser has not got.
vi.mock('@/components/maps/maplibre-canvas', () => ({ default: () => null, MaplibreCanvas: () => null, MapLibreCanvas: () => null }))

import { EventSpark } from './event-spark'

let host: HTMLDivElement
let root: Root
const button = (name: RegExp) => [...host.querySelectorAll('button')].find((b) => name.test(b.textContent?.trim() ?? ''))!
const press = (name: RegExp) => act(async () => button(name).click())

beforeEach(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  vi.clearAllMocks()
  h.spark.mockResolvedValue({ ok: false, reason: 'ai_unavailable' })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => {
    root.render(<EventSpark groups={[{ id: 'space-1', name: 'Sample Studio', kind: 'space' }] as never} defaultGroupId="space-1" />)
  })
  await press(/Answer a few questions/)
  const box = host.querySelector('textarea')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, 'Beach walk')
    box.dispatchEvent(new Event('input', { bubbles: true }))
  })
  for (let i = 0; i < 3; i++) await press(/^Continue$/)
  await press(/^Organize event details$/)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('posting an event when Vera is off (LIVE-4795)', () => {
  it('opens the full form with the answers in it', () => {
    expect(host.textContent).toContain('Vera is off right now, so here is the full form with your answers filled in.')
    expect(host.querySelector<HTMLInputElement>('#event-title')!.value).toBe('Beach walk')
  })

  it('says the event is posted while its page opens', async () => {
    h.create.mockResolvedValue({ data: { slug: 'beach-walk' } })
    await press(/^Create Event$/)
    expect(host.textContent).toContain('Your event is posted. Opening it now…')
    expect(h.push).toHaveBeenCalledWith('/events/beach-walk')
  })

  it('keeps the form and says so when the connection drops', async () => {
    h.create.mockRejectedValue(new Error('Failed to fetch'))
    await press(/^Create Event$/)
    expect(host.textContent).toContain('We could not reach Frequency.')
    expect(host.querySelector<HTMLInputElement>('#event-title')!.value).toBe('Beach walk')
    expect(button(/^Create Event$/).hasAttribute('disabled')).toBe(false)
  })
})
