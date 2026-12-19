import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ShearCollectiveMap } from './shear-collective-map'

describe('Shear Collective visitor map', () => {
  it.each(['', '/', '/sites/shearkarma/', '/preview'])('keeps all eight direct links in the site at %s', (siteBase) => {
    const html = renderToStaticMarkup(<ShearCollectiveMap siteBase={siteBase} />)
    const pages = ['rooms', 'memberships', 'practitioners', 'gatherings', 'collective', 'workshops', 'shop', 'visit']
    expect(Array.from(html.matchAll(/<a\b[^>]*?href="([^"]+)"/g), match => match[1]).sort())
      .toEqual(pages.map(slug => siteBase.replace(/\/+$/, '') + '/' + slug).sort())
    expect(html).not.toMatch(/salon|glossgenius|\/manage|\/admin|\/book|\/join|shearkarma\.com/i)
    expect(html.match(/aria-haspopup="dialog"/g)).toHaveLength(9)
    expect(html).toContain('Where would you like to begin?')
    expect(html).toContain('Close guide')
    expect(html).toContain('var(--shk-leaf)')
  })
})

