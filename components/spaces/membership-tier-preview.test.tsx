import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { MemberBenefit } from '@/lib/spaces/benefits'
import { MembershipTierPreview } from './membership-tier-preview'

const tiers = [
  { id: 'practice', name: 'Practice', isActive: true },
  { id: 'studio', name: 'Studio', isActive: true },
  { id: 'retired', name: 'Hidden', isActive: false },
]
const sample: MemberBenefit = {
  id: 'sample', spaceId: 's', label: 'Half price', tierIds: ['practice'], kind: 'percent',
  value: 5000, maxUses: 1, period: 'month', startsAt: null, endsAt: null, isActive: true, scope: 'space_events',
}
const preview = (benefits: MemberBenefit[]) => renderToStaticMarkup(
  <MembershipTierPreview spaceId="s" tiers={tiers} benefits={benefits} now="2027-01-01T00:00:00Z" />,
)
describe('saved member benefit preview', () => {
  it('shows the winning discount once and keeps the second tier at its own price', () => {
    const html = preview([
      sample,
      { ...sample, id: 'lower', label: 'Second offer', value: 3000 },
      { ...sample, id: 'studio', label: 'Pass', tierIds: ['studio'], kind: 'included', scope: 'products' },
    ])
    expect(html).toContain('Half price')
    expect(html).toContain('$11')
    expect(html).not.toContain('Second offer')
    expect(html).toContain('Included')
    expect(html).not.toContain('Hidden')
    expect(html.split('Half price')).toHaveLength(2)
  })
  it('ignores expired, foreign and inactive benefits and collapses an empty preview', () => {
    expect(preview([])).toBe('')
    expect(preview([
      { ...sample, endsAt: '2026-12-31T00:00:00Z' },
      { ...sample, spaceId: 'other' },
      { ...sample, isActive: false },
    ])).not.toContain('Half price')
  })
})
