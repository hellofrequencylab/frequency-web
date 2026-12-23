import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { StewardInviteView } from '@/lib/hunts/partner-store'

vi.mock('@/app/(main)/hunts/partners/actions', () => ({ invitePartnerAction: vi.fn(), revokePartnerAction: vi.fn(), stewardAnswerAction: vi.fn() }))

import { HuntPartnerList, HuntStewardInvite } from './partner-screens'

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

// Owner decision, 21 December 2026: the organiser is shown that a venue withdrew and what it means.
describe('the organiser partner list when a venue withdrew', () => {
  const item = (spaceName: string, status: 'accepted' | 'withdrawn' | 'suspended') => ({ spaceId: `id-${spaceName}`, spaceName, stewardName: null, status, live: status === 'accepted', termsCurrent: true })
  it('says which venue withdrew, that players can still finish, and how to bring it back', () => {
    const html = renderToStaticMarkup(<HuntPartnerList huntId="hunt-1" view={{ partners: [item('Sample Print Shop', 'withdrawn'), item('Sample Cafe', 'accepted')], termsApproved: true }} said={null} />)
    expect(html).toContain('Sample Print Shop withdrew from this Hunt')
    expect(html).toContain('Players finish on the stops that are left')
    expect(html).toContain('send a new invite')
    expect(html).toContain('role="status"')
    expect(html).not.toContain('Sample Cafe withdrew')
  })
  it('says nothing of the kind while no venue has withdrawn, or when the organiser ended it', () => {
    const html = renderToStaticMarkup(<HuntPartnerList huntId="hunt-1" view={{ partners: [item('Sample Print Shop', 'suspended'), item('Sample Cafe', 'accepted')], termsApproved: true }} said={null} />)
    expect(html).not.toContain('withdrew from this Hunt')
    expect(html).toContain('Ended by the organiser')
  })
})

// Owner decision, 21 December 2026: a venue whose Space is suspended or archived closes its stops, and the organiser is told why.
describe('the organiser partner list when a venue Space is not active', () => {
  const item = (spaceName: string, spaceActive: boolean, status: 'accepted' | 'withdrawn' = 'accepted') => ({ spaceId: `id-${spaceName}`, spaceName, stewardName: null, status, live: status === 'accepted', termsCurrent: true, spaceActive })
  it('names the venue, says its stop is closed, that players can still finish, and that it reopens by itself', () => {
    const html = renderToStaticMarkup(<HuntPartnerList huntId="hunt-1" view={{ partners: [item('Sample Print Shop', false), item('Sample Cafe', true)], termsApproved: true }} said={null} />)
    expect(html).toContain('Sample Print Shop is not active on Frequency right now')
    expect(html).toContain('a stop there is closed')
    expect(html).toContain('Players finish on the stops that are left')
    expect(html).toContain('opens again by itself when the Space is active')
    expect(html).not.toContain('Sample Cafe is not active')
  })
  it('says nothing of the kind while every Space is active, or for a venue that already withdrew', () => {
    const html = renderToStaticMarkup(<HuntPartnerList huntId="hunt-1" view={{ partners: [item('Sample Print Shop', false, 'withdrawn'), item('Sample Cafe', true)], termsApproved: true }} said={null} />)
    expect(html).not.toContain('is not active on Frequency')
    expect(html).toContain('Sample Print Shop withdrew from this Hunt')
  })
})

describe('ending a partner asks the organiser to confirm what changes (owner decision, 21 December 2026)', () => {
  const list = { termsApproved: true, partners: [{ spaceId: 'space-1', spaceName: 'Sample Print Shop', stewardName: 'Sam Steward', status: 'accepted' as const, live: true, termsCurrent: true }] }
  const effects = { closingStops: ['Sample Print Shop'], stopsLeft: 2, trailEnds: false, ruleShortened: true, rewards: [{ title: 'Print Shop poster', why: 'stop_closed' as const, stops: ['Sample Print Shop'] }] }

  it('the list button carries no confirmation, so the first press ends nothing', () => {
    const html = renderToStaticMarkup(<HuntPartnerList huntId="hunt-1" view={list} said={null} />)
    expect(html).toContain('End partnership')
    expect(html).not.toContain('name="confirm"')
    expect(html).not.toContain('End the partnership with')
  })

  it('states which stop closes, that the Trail can still be finished, and which reward goes out of reach, with the fingerprint on the only confirming button', () => {
    const html = renderToStaticMarkup(
      <HuntPartnerList huntId="hunt-1" view={list} said={null} removal={{ spaceId: 'space-1', preview: { ok: true, spaceName: 'Sample Print Shop', needsConfirm: true, effects, token: 'abc123abc123abc123abc123' } }} />,
    )
    expect(html).toContain('End the partnership with Sample Print Shop?')
    expect(html).toContain('This stop closes: Sample Print Shop.')
    expect(html).toContain('Players can still finish, on the 2 stops that are left.')
    expect(html).toContain('Print Shop poster needs Sample Print Shop. Only players who already confirmed that stop can claim it.')
    expect(html.match(/name="confirm" value="abc123abc123abc123abc123"/g)).toHaveLength(1)
    expect(html).toContain('Keep the partnership')
    expect(html).toContain('href="/hunts/edit/hunt-1/partners"')
    expect(html).not.toMatch(/—/)
  })

  it('says plainly that the Trail ends when the last stop would close', () => {
    const html = renderToStaticMarkup(
      <HuntPartnerList huntId="hunt-1" view={list} said={null} removal={{ spaceId: 'space-1', preview: { ok: true, spaceName: 'Sample Print Shop', needsConfirm: true, effects: { ...effects, stopsLeft: 0, trailEnds: true, ruleShortened: false, rewards: [] }, token: 't'.repeat(24) } }} />,
    )
    expect(html).toContain('No stop is left after this, so the Trail ends for players.')
    expect(html).not.toContain('Players can still finish')
  })

  it('offers no confirming button when the Trail could not be read, and a way back', () => {
    const html = renderToStaticMarkup(<HuntPartnerList huntId="hunt-1" view={list} said={null} removal={{ spaceId: 'space-1', preview: { ok: false, reason: 'route_unchecked' } }} />)
    expect(html).toContain('Nothing was ended')
    expect(html).toContain('We could not check the live Trail just now')
    expect(html).not.toContain('name="confirm"')
    expect(html).toContain('Back to the list')
  })

  it('tells the organiser when the Trail changed while they were deciding', () => {
    const html = renderToStaticMarkup(<HuntPartnerList huntId="hunt-1" view={list} said="effects_changed" />)
    expect(html).toContain('The Trail changed while you were deciding, so nothing was ended.')
  })
})
