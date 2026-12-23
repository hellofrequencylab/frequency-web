import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { MemberBenefit } from '@/lib/spaces/benefits'
import { MembershipTierPreview } from './membership-tier-preview'

it('prices only what a checkout applies, and names the rest as not applied yet', () => {
  const b: MemberBenefit = {
    id: 'b', spaceId: 's', label: 'Shop half price', tierIds: ['t'], kind: 'percent', value: 5000, maxUses: null,
    period: null, startsAt: null, endsAt: null, isActive: true, scope: 'products',
  }
  const html = renderToStaticMarkup(
    <MembershipTierPreview spaceId="s" tiers={[{ id: 't', name: 'Gold', isActive: true }]} benefits={[b]} now="2027-01-01T00:00:00Z" />,
  )
  expect(html).toContain('Not applied at checkout yet: Shop half price')
  expect(html).not.toContain('$11')
  expect(html.match(/<dt/g)).toHaveLength(1)
})
