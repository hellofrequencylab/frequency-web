import { expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { CampaignList } from './campaign-list'

vi.mock('@/lib/spaces/campaigns', () => ({
  listSpaceCampaigns: async (spaceId: string) => spaceId === 'studio' ? [
    { id: 'invite', status: 'sent', subject: 'Summer gathering', body: 'Meet here.\n<script>unsafe</script>', recipientCount: 1 },
    { id: 'blank', status: 'draft', subject: 'Autumn', body: ' ' },
  ] : [],
}))

it('lets the team review saved plain text under the Relay campaign anchor', async () => {
  const html = renderToStaticMarkup(await CampaignList({ spaceId: 'studio' }))
  expect(html).toContain('id="campaign-invite"')
  expect(html.match(/<details/g)).toHaveLength(1)
  expect(html).toContain('Review message')
  expect(html).toContain('Meet here.\n&lt;script&gt;unsafe&lt;/script&gt;')
  expect(html).not.toContain('<script>')
})
