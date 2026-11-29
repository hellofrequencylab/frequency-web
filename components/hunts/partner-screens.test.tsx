import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { StewardInviteView } from '@/lib/hunts/partner-store'

vi.mock('@/app/(main)/hunts/partners/actions', () => ({ invitePartnerAction: vi.fn(), revokePartnerAction: vi.fn(), stewardAnswerAction: vi.fn() }))

import { HuntStewardInvite } from './partner-screens'

const view = (over: Partial<StewardInviteView> = {}): StewardInviteView => ({
  huntId: 'hunt-1',
  spaceId: 'space-1',
  spaceName: 'Soul Scape',
  huntTitle: 'North County Trail',
  status: 'invited',
  live: false,
  isInvitee: true,
  termsApproved: true,
  termsCurrent: true,
  termsVersion: 'abcdef0123456789',
  ...over,
})

describe('the steward invite screen (FH-029T)', () => {
  it('shows every section of the terms above the accept button', () => {
    const html = renderToStaticMarkup(<HuntStewardInvite view={view()} said={null} />)
    for (const heading of ['What a partner is', 'Who owns what', 'Hours and staffing', 'Data roles', 'Fallback', 'Exit and withdrawal', 'Pinned terms']) {
      expect(html).toContain(heading)
    }
    expect(html).toContain('Version abcdef012345')
    expect(html.indexOf('Pinned terms')).toBeLessThan(html.indexOf('Accept the terms'))
    expect(html).not.toMatch(/href="[^"]*\.md/)
  })

  it('shows no terms and no accept button when the terms changed since the invite', () => {
    const html = renderToStaticMarkup(<HuntStewardInvite view={view({ termsCurrent: false })} said={null} />)
    expect(html).not.toContain('Who owns what')
    expect(html).not.toContain('Accept the terms')
    expect(html).toContain('Decline')
  })
})
