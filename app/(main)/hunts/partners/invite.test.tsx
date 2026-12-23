// LIVE-4612: the organiser reads "sent" only when a notice was queued, and gets the link otherwise.
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ invite: vi.fn(), notice: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error(to) } }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'organiser' }) }))
vi.mock('@/lib/hunts/flags', () => ({ huntSwitchOn: () => true }))
vi.mock('@/lib/hunts/partner-store', () => ({ revokePartner: vi.fn(), invitePartner: m.invite, respondAsSteward: vi.fn() }))
vi.mock('@/lib/hunts/partner-invite-notice', () => ({ sendPartnerInviteNotice: m.notice }))

import { HuntPartnerList } from '@/components/hunts/partner-screens'
import { invitePartnerAction } from './actions'

const HUNT = '00000000-0000-4000-8000-000000000021'
const said = async () => {
  const f = new FormData()
  for (const [k, v] of Object.entries({ huntId: HUNT, spaceSlug: 'sample-shop', stewardHandle: 'sam' })) f.set(k, v)
  return invitePartnerAction(f).then(() => null, (e: Error) => new URL(e.message, 'http://x').searchParams.get('said'))
}
beforeEach(() => { m.invite.mockReset().mockResolvedValue({ ok: true }); m.notice.mockReset().mockResolvedValue(true) })

it('says sent when it was, and hands over the link when it was not', async () => {
  expect(await said()).toBe('invited')
  m.notice.mockResolvedValue(false)
  expect(await said()).toBe('invite_link')
})

it('sends nothing when the invite was refused', async () => {
  m.invite.mockResolvedValue({ ok: false, reason: 'not_a_steward' })
  expect(await said()).toBe('not_a_steward')
  expect(m.notice).not.toHaveBeenCalled()
})

it('offers a copy button beside an open invite', () => {
  const partners = [{ spaceId: 'space-1', spaceName: 'Sample Shop', stewardName: 'Sam', status: 'invited' as const, live: false, termsCurrent: true }]
  const html = renderToStaticMarkup(<HuntPartnerList huntId="hunt-1" view={{ partners, termsApproved: true }} said="invite_link" />)
  expect(html).toContain('did not send a notice')
  expect(html).toContain('Copy link')
})
