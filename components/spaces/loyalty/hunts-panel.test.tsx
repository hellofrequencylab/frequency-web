import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import type { LoyaltyHunt } from '@/lib/loyalty/hunts'

// LIVE-4802: who is offered what on a Regulars hunt. The server is the gate; this is only what the panel shows.
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/lib/loyalty/hunt-actions', () => ({}))
vi.mock('@/components/hunts/import-trail-button', () => ({ ImportTrailButton: () => null }))
import { HuntsPanel } from './hunts-panel'

const hunt = (status: LoyaltyHunt['status']): LoyaltyHunt => ({
  id: 'h', slug: 'h', hostSpaceId: 'host', hostSpaceName: 'Host Hall', title: 'Main Street', description: null, startsOn: '2027-01-01', endsOn: '2027-02-01',
  rewardTitle: 'A tote', rewardValueCents: 0, rewardNote: null, status,
  stops: [
    { spaceId: 'host', spaceName: 'Host Hall', spaceSlug: 'host', status: 'accepted', host: true },
    { spaceId: 'cafe', spaceName: 'Corner Cafe', spaceSlug: 'cafe', status: 'accepted', host: false },
    { spaceId: 'shop', spaceName: 'Print Shop', spaceSlug: 'shop', status: 'invited', host: false },
  ],
})
const html = (spaceId: string, status: LoyaltyHunt['status']) => renderToStaticMarkup(<HuntsPanel spaceId={spaceId} hunts={[hunt(status)]} canHost />)

it('offers the host edit, delete and both removals on a draft, and only the unanswered invite once live', () => {
  const draft = html('host', 'draft')
  for (const text of ['>Edit<', '>Delete<', 'Take Corner Cafe off the hunt', 'Withdraw the invite to Print Shop']) expect(draft).toContain(text)
  expect(draft).not.toContain('Take Host Hall off')
  const live = html('host', 'live')
  expect(live).toContain('Withdraw the invite to Print Shop')
  for (const text of ['>Edit<', '>Delete<', 'Take Corner Cafe off']) expect(live).not.toContain(text)
  expect(html('host', 'ended')).not.toContain('Withdraw the invite')
})

it('offers a joined Space a way out until the hunt is live, and none of the host controls', () => {
  expect(html('cafe', 'draft')).toContain('Leave the hunt')
  expect(html('cafe', 'live')).not.toContain('Leave the hunt')
  for (const text of ['>Edit<', '>Delete<', 'off the hunt', 'Withdraw']) expect(html('cafe', 'draft')).not.toContain(text)
})
