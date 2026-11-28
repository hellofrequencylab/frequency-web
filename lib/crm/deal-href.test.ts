import { describe, expect, it } from 'vitest'
import { dealHref } from './deal-href'

describe('dealHref (SCAN-1380)', () => {
  it('opens a Frequency deal on the Console Pipeline board', () => {
    expect(dealHref('d1', { id: 'root', slug: 'frequency' }, 'root')).toBe('/admin/crm/pipeline/d1')
  })
  it("opens any other Space's deal on its CRM Pipeline view", () => {
    expect(dealHref('d1', { id: 'sp', slug: 'royaltemple' }, 'root')).toBe('/spaces/royaltemple/crm?view=pipeline')
    expect(dealHref('d1', { id: 'sp', slug: 'royaltemple' }, null)).toBe('/spaces/royaltemple/crm?view=pipeline')
  })
})
