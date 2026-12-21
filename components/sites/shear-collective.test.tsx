import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { isShearCollective, ShearCollectiveFooterBrand, shearFooterColumns, shearNavLinks } from './shear-chrome'

const links = [
  { label: 'Home', href: '/' },
  { label: 'Practitioners', href: '/practitioners' },
  { label: 'Gatherings', href: '/gatherings' },
  { label: 'Workshops', href: '/workshops' },
  { label: 'Rooms', href: '/rooms' },
  { label: 'Membership', href: '/memberships' },
  { label: 'Shop', href: '/shop' },
  { label: 'For hosts', href: '/collective' },
  { label: 'Visit', href: '/visit' },
]
const tagline = 'Healing Collective · Carlsbad, California'

describe('Shear Collective chrome', () => {
  it('requires the intended Space and either its own tagline or both destinations', () => {
    const short = links.slice(1, 4)
    expect(isShearCollective('shearkarma', tagline, short)).toBe(true)
    expect(isShearCollective('shearkarma', null, links)).toBe(true)
    expect(isShearCollective('another-space', tagline, links)).toBe(false)
    expect(isShearCollective(null, tagline, links)).toBe(false)
    expect(isShearCollective('shearkarma', null, short)).toBe(false)
    const nav = shearNavLinks(short, '/', '/rooms', true)
    expect(JSON.stringify(nav)).not.toMatch(/non-toxic|salon|consultation/i)
  })

  it('links Explore to the map and lists Map once as the first destination', () => {
    const map = { label: 'Collective map', href: '/preview/map/?view=all#start', current: true }
    const nav = shearNavLinks([...links, map], '/', '/rooms', true)
    expect(nav.map((l) => l.label)).toEqual(['Explore', 'Gather', 'Host', 'Shop'])
    expect(nav[0]).toMatchObject({ href: map.href, current: true, mega: { linkedLabel: true } })
    expect(nav[0]?.mega?.links.map((l) => l.label)).toEqual(['Map', 'Practitioners', 'Visit'])
    expect(nav[0]?.mega?.links[0]?.href).toBe(map.href)
    expect(nav[1]?.mega?.linkedLabel).toBeFalsy()
    expect(shearNavLinks(links, '/', null, true)[0]?.mega?.linkedLabel).toBeFalsy()
    const onVisit = shearNavLinks([{ ...map, current: false }, { label: 'Visit', href: '/visit', current: true }], '/', null, true)
    expect(onVisit[0]?.current).toBe(false)
  })

  it('keeps every page in desktop and mobile navigation without inheriting appointment copy', () => {
    const nav = shearNavLinks(links, '/', '/rooms', true)
    expect(nav.map((n) => n.label)).toEqual(['Explore', 'Gather', 'Host', 'Shop'])
    const destinations = nav.flatMap((n) => n.mega?.links.map((l) => l.href) ?? [n.href])
    expect(destinations.sort()).toEqual(links.slice(1).map((l) => l.href).sort())
    expect(nav[0]?.mega?.feature?.href).toBe('/gatherings')
    expect(nav[2]?.mega?.links.map((l) => l.label)).toEqual(['Rooms', 'Membership', 'For hosts'])
    const columns = shearFooterColumns(links, null, true)
    expect(columns.map((c) => c.title)).toEqual(['Explore', 'Gather', 'Host'])
    expect(columns.flatMap((c) => c.links.map((l) => l.href)).sort()).toEqual(destinations)
    const footer = renderToStaticMarkup(<ShearCollectiveFooterBrand />)
    expect(footer).toContain('Healing Collective')
    expect(footer).toContain('Carlsbad')
    expect(JSON.stringify({ nav, columns, footer })).not.toMatch(/salon|\bspa\b|hair|consultation|glossgenius|shearkarma\.com|402-5844|certified/i)
  })

  it('preserves owner labels, path prefixes, unknown pages and custom footer columns', () => {
    const pages = [
      { label: 'Rent a space', href: '/preview/rooms/' },
      { label: 'Our team', href: '/preview/practitioners#team' },
      { label: 'Directions', href: '/preview/directions' },
    ]
    expect(isShearCollective('shearkarma', null, pages)).toBe(true)
    const nav = shearNavLinks(pages, '/preview', null, true)
    expect(nav[0]?.mega?.links.map((l) => l.label)).toEqual(['Our team', 'Directions'])
    expect(nav[0]?.mega?.feature).toBeNull()
    expect(nav[1]).toEqual(pages[0])
    const saved = [{ title: 'Find us', links: [pages[2]!] }]
    expect(shearFooterColumns(pages, saved, true)).toEqual(saved)
  })

  it('keeps the original theme kit intact', () => {
    const original = [{ label: 'Salon', href: '/salon' }, { label: 'The Collective', href: '/collective' }]
    expect(isShearCollective('shearkarma', 'Salon · Spa · Healing', original)).toBe(false)
    expect(isShearCollective('shearkarma', null, [...original, { label: 'Rooms', href: '/rooms' }])).toBe(false)
    expect(shearNavLinks(original, '/', '/book')[0]?.label).toBe('Services')
  })
})
