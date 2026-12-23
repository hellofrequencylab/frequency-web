// The organiser's end-partner action: the first press writes nothing and lands on the confirmation,
// and only a press that carries the fingerprint of what was shown reaches the store with it.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  revokePartner: vi.fn(),
  profile: { id: 'organiser' } as { id: string } | null,
  on: true,
  redirect: vi.fn((to: string) => { throw new Error(`REDIRECT ${to}`) }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => mocks.profile }))
vi.mock('@/lib/hunts/flags', () => ({ huntSwitchOn: () => mocks.on }))
vi.mock('@/lib/hunts/partner-store', () => ({ revokePartner: mocks.revokePartner, invitePartner: vi.fn(), respondAsSteward: vi.fn() }))

import { revokePartnerAction } from './actions'

const HUNT = '00000000-0000-4000-8000-000000000021'
const SHOP = '00000000-0000-4000-8000-000000000012'
const form = (extra: Record<string, string> = {}) => {
  const f = new FormData()
  for (const [k, v] of Object.entries({ huntId: HUNT, spaceId: SHOP, ...extra })) f.set(k, v)
  return f
}
const landed = async (f: FormData) => revokePartnerAction(f).then(() => null, (e: Error) => e.message.replace('REDIRECT ', ''))

beforeEach(() => {
  mocks.revokePartner.mockReset()
  mocks.profile = { id: 'organiser' }
  mocks.on = true
})

describe('revokePartnerAction', () => {
  it('sends no confirmation on the first press and lands on the confirmation panel', async () => {
    mocks.revokePartner.mockResolvedValue({ ok: false, reason: 'confirm_needed' })
    expect(await landed(form())).toBe(`/hunts/edit/${HUNT}/partners?confirm=${SHOP}`)
    expect(mocks.revokePartner).toHaveBeenCalledWith(HUNT, 'organiser', SHOP, expect.any(String), null)
  })

  it('passes the fingerprint from the confirmation, and says ended when the store ends it', async () => {
    mocks.revokePartner.mockResolvedValue({ ok: true })
    expect(await landed(form({ confirm: 'abc123abc123abc123abc123' }))).toBe(`/hunts/edit/${HUNT}/partners?said=ended`)
    expect(mocks.revokePartner).toHaveBeenCalledWith(HUNT, 'organiser', SHOP, expect.any(String), 'abc123abc123abc123abc123')
  })

  it('shows the confirmation again, with a note, when the Trail changed in between', async () => {
    mocks.revokePartner.mockResolvedValue({ ok: false, reason: 'effects_changed' })
    expect(await landed(form({ confirm: 'stale' }))).toBe(`/hunts/edit/${HUNT}/partners?confirm=${SHOP}&said=effects_changed`)
  })

  it('reports any other refusal on the list', async () => {
    mocks.revokePartner.mockResolvedValue({ ok: false, reason: 'route_unchecked' })
    expect(await landed(form({ confirm: 'x' }))).toBe(`/hunts/edit/${HUNT}/partners?said=route_unchecked`)
  })

  it('does nothing for a signed-out caller, a bad id, or while partners are switched off', async () => {
    mocks.profile = null
    expect(await landed(form())).toBeNull()
    mocks.profile = { id: 'organiser' }
    expect(await landed(form({ spaceId: 'not-an-id' }))).toBeNull()
    mocks.on = false
    expect(await landed(form())).toBeNull()
    expect(mocks.revokePartner).not.toHaveBeenCalled()
  })
})
