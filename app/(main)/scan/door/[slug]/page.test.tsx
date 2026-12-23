import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import DoorScanPage from './page'
import DoorScanLoading from './loading'

// The Scan tickets page asks the same gate as its actions, before it reads a review, a count or signs
// an offline shift. Mocked: sign-in, the event read, the gate's answer and the store.
const mocks = vi.hoisted(() => ({ caps: vi.fn(), shell: vi.fn(), scanner: vi.fn(), list: vi.fn(), me: vi.fn(), event: vi.fn(), door: vi.fn(), reviews: vi.fn(), counts: vi.fn(), sign: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: mocks.me }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.event }) }) }) }),
}))
vi.mock('@/lib/events/door-access', () => ({ doorAccess: mocks.door }))
vi.mock('@/lib/events/ticket-pass-store', () => ({ listDoorReviews: mocks.reviews, doorCounts: mocks.counts }))
vi.mock('@/lib/events/door-shift', () => ({ signDoorShift: mocks.sign }))
vi.mock('@/lib/core/load-capabilities', () => ({ getEventCapabilities: mocks.caps }))
vi.mock('@/components/templates', () => ({ FocusTemplate: (p: { children: unknown }) => (mocks.shell(p), p.children) }))
// The layer portals on the client; the gate is what is under test, so it renders in place here.
vi.mock('@/components/scan/screen-layer', () => ({ ScreenLayer: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('@/components/events/door-scanner', () => ({ DoorScanner: (p: unknown) => (mocks.scanner(p), null) }))
vi.mock('@/components/events/door-reviews', () => ({ DoorReviews: (p: unknown) => (mocks.list(p), null) }))
vi.mock('server-only', () => ({}))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND') },
  redirect: (to: string) => { throw new Error('REDIRECT ' + to) },
}))

const render = async (view?: string) => renderToStaticMarkup(await open(view))
const open = (view?: string) => DoorScanPage({ params: Promise.resolve({ slug: 'open-studio' }), searchParams: Promise.resolve({ view }) })

beforeEach(() => {
  vi.resetAllMocks()
  mocks.me.mockResolvedValue('local-member')
  mocks.event.mockResolvedValue({ data: { id: 'event', title: 'Open Studio' } })
  mocks.reviews.mockResolvedValue([])
  mocks.counts.mockResolvedValue({ in: 0, total: 3 })
  mocks.sign.mockReturnValue('shift')
  mocks.caps.mockResolvedValue(new Set(['event.editSettings']))
})

describe('the Scan tickets page gate', () => {
  it.each([undefined, 'review'])('answers not found, reads nothing and signs no shift without a door role (view %s)', async (view) => {
    mocks.door.mockResolvedValue(null)
    await expect(open(view)).rejects.toThrow('NOT_FOUND')
    expect(mocks.door).toHaveBeenCalledWith('event', 'local-member')
    expect(mocks.reviews).not.toHaveBeenCalled()
    expect(mocks.counts).not.toHaveBeenCalled()
    expect(mocks.sign).not.toHaveBeenCalled()
  })

  it.each(['host', 'cohost', 'events_staff'])('opens for the %s and signs the shift in their own name', async (role) => {
    mocks.door.mockResolvedValue(role)
    await expect(open()).resolves.toBeTruthy()
    expect(mocks.sign).toHaveBeenCalledWith('event', 'local-member')
  })

  it('sends a signed-out visitor to sign in and back, and hides an unknown event', async () => {
    mocks.me.mockResolvedValue(null)
    await expect(open()).rejects.toThrow('REDIRECT /sign-in?next=%2Fscan%2Fdoor%2Fopen-studio')
    mocks.me.mockResolvedValue('local-member')
    mocks.event.mockResolvedValue({ data: null })
    await expect(open()).rejects.toThrow('NOT_FOUND')
    expect(mocks.door).not.toHaveBeenCalled()
  })

  it('leads someone who can open Manage back to the guest list', async () => {
    mocks.door.mockResolvedValue('host')
    await render()
    expect(mocks.shell.mock.calls[0][0].back).toEqual({ href: '/events/open-studio/manage?section=guests', label: 'Guest list' })
    expect(mocks.scanner.mock.calls[0][0]).toMatchObject({ guestList: true, shift: 'shift' })
  })

  it('leads a cohost, who cannot open Manage, back to the event from the scanner and from the reviews', async () => {
    mocks.door.mockResolvedValue('cohost')
    mocks.caps.mockResolvedValue(new Set())
    await render()
    expect(mocks.shell.mock.calls[0][0].back).toEqual({ href: '/events/open-studio', label: 'Event' })
    expect(mocks.scanner.mock.calls[0][0]).toMatchObject({ guestList: false })
    await render('review')
    expect(mocks.shell.mock.calls[1][0].back).toEqual({ href: '/scan/door/open-studio', label: 'Scan tickets' })
    expect(mocks.list.mock.calls[0][0]).toMatchObject({ guestList: false, reviews: [] })
  })

  it('says the scanner is opening while the page loads', () => {
    expect(renderToStaticMarkup(<DoorScanLoading />)).toContain('role="status" aria-label="Opening the scanner"')
  })
})
