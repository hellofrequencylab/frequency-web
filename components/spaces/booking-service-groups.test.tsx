import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('@/lib/spaces/booking-actions', () => ({
  listOpenSlotsForService: vi.fn(() => new Promise(() => {})),
  listGuestOpenSlotsAction: vi.fn(() => new Promise(() => {})),
}))

import { BookingServiceMember, groupServices } from './booking-service-member'
import type { ServiceType } from '@/lib/spaces/booking'
import { cleanServiceCategory, readServiceCategories, serviceCategoriesPatch } from '@/lib/spaces/booking-terms'
import { SHEAR_CSS } from '@/components/sites/shear-css'

const svc = (id: string, name: string, category: string | null) =>
  ({ id, name, category, durationMinutes: 60, description: null, location: null, questions: [], priceCents: null, active: true, sortOrder: 0, productId: null, minNoticeMinutes: null, bookingWindowDays: null }) as unknown as ServiceType

const draw = (services: ServiceType[]) => renderToStaticMarkup(<BookingServiceMember spaceId="s1" services={services} timezone="America/Los_Angeles" />)

// LIVE-3912: a Space with many services sorts them under the groups the owner set (Shear Karma lists 32).
describe('the Book page groups services (LIVE-3912)', () => {
  it('keeps the owner\'s order and gathers ungrouped services last', () => {
    const g = groupServices([svc('a', 'Rooting', 'Color Design'), svc('b', 'Be Balanced', 'Scalp Spa'), svc('c', 'Gloss', 'Color Design'), svc('d', 'Consult', null)])
    expect(g.map((x) => x.name)).toEqual(['Color Design', 'Scalp Spa', 'More services'])
    expect(g[0].services.map((s) => s.id)).toEqual(['a', 'c'])
    expect(g[0].id).toBe('services-color-design')
  })

  it('draws each group under its own heading with links to jump between them', () => {
    const html = draw([svc('a', 'Rooting', 'Color Design'), svc('b', 'Be Balanced', 'Scalp Spa')])
    expect(html).toContain('data-service-groups-nav')
    expect(html).toContain('href="#services-scalp-spa"')
    expect(html.match(/data-service-group-name/g)?.length).toBe(2)
    expect(html).toContain('id="services-color-design"')
  })

  it('stays one flat list with one group or none', () => {
    expect(draw([svc('a', 'Rooting', 'Color'), svc('b', 'Gloss', 'Color')])).not.toContain('data-service-group')
    expect(draw([svc('a', 'Rooting', null), svc('b', 'Gloss', null)])).not.toContain('data-service-group')
  })

  it('cleans a group name to one short line', () => {
    expect(cleanServiceCategory('  Scalp \n Spa  ')).toBe('Scalp Spa')
    expect(cleanServiceCategory('   ')).toBeNull()
    expect(cleanServiceCategory('x'.repeat(80))?.length).toBe(60)
  })

  it('lets the owner set the group, and saves it', () => {
    const form = readFileSync('components/spaces/booking-service-types-form.tsx', 'utf8')
    expect(form).toContain('Group (optional)')
    expect(form).toMatch(/category: r\.category\.trim\(\) \|\| null/)
    const lib = readFileSync('lib/spaces/booking.ts', 'utf8')
    expect(lib).toMatch(/patchSpacePreferences\(spaceId, serviceCategoriesPatch\(groups\)\)/)
    expect(lib).toMatch(/category: groups\[s\.id\] \?\? null/)
  })

  it('keeps the groups on the Space\'s preferences, by service id', () => {
    expect(serviceCategoriesPatch({ a: ' Scalp  Spa ', b: null, c: '' })).toEqual({ bookingCategories: { a: 'Scalp Spa' } })
    expect(readServiceCategories({ bookingCategories: { a: 'Color', b: 4, c: '  ' } })).toEqual({ a: 'Color' })
    expect(readServiceCategories(null)).toEqual({})
  })

  it('dresses the group headings and links in the Shear theme', () => {
    expect(SHEAR_CSS).toMatch(/\[data-service-group-name\]\{font-family:var\(--shk-font-display\)/)
    expect(SHEAR_CSS).toMatch(/\[data-service-groups-nav\] a\{/)
  })
})
