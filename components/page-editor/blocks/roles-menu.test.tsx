import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { rolesComponents } from '@/components/page-editor/blocks/roles'
import { ROLES } from '@/lib/blocks/roles/roles'

// THE SERVICE MENU (LIVE-3856): the Offerings block's long-list layout, in every theme. Rows keep the owner's order, each group
// word opens its own section, the chips jump to each section only when there are two or more, and a row keeps its editor path.
const render = (props: Record<string, unknown>) =>
  renderToStaticMarkup((rolesComponents[ROLES.offerings.type].render as (p: unknown) => React.ReactElement)({ variant: 'menu', title: 'The menu', ...props, puck: {} }))
const row = (title: string, group: string, extra: Record<string, unknown> = {}) => ({ title, body: `${title} line.`, price: '$90', meta: '60 min', group, ...extra })

describe('Offerings: the Service menu', () => {
  it('opens one section per group, in the order the owner wrote them, and chips that jump to each', () => {
    const html = render({ id: 'blk1', items: [row('Haircut', 'Hair'), row('Gloss', 'Colour'), row('Blowout', 'Hair'), row('Highlights', 'Colour')] })
    expect([...html.matchAll(/data-part="group-title">([^<]+)</g)].map((m) => m[1])).toEqual(['Hair', 'Colour'])
    expect([...html.matchAll(/<a href="#([^"]+)"/g)].map((m) => m[1])).toEqual(['menu-blk1-hair', 'menu-blk1-colour'])
    expect(html).toContain('id="menu-blk1-hair"')
    // Blowout (written third) sits under Hair, and keeps its own editor path.
    expect(html.indexOf('Blowout')).toBeLessThan(html.indexOf('Gloss'))
    expect(html).toContain('data-el="items.2"')
  })

  it('shows no chips and no heading for a single list', () => {
    const html = render({ items: [row('Reiki', ''), row('Soul Rejuvenation', '')] })
    expect(html).not.toContain('data-part="jump"')
    expect(html).not.toContain('data-part="group-title"')
    expect(render({ items: [row('Reiki', 'Healing')] })).not.toContain('data-part="jump"')
  })

  it('gives a row its own button, its price over its details, and a photo only when it has one', () => {
    const html = render({ items: [row('Haircut', 'Hair', { label: 'Book', href: 'https://example.com/book', image: 'https://example.com/a.jpg' }), row('Gloss', 'Hair')] })
    expect(html).toMatch(/data-part="aside"><span data-part="price">\$90<\/span><span data-part="meta"><span>60 min<\/span><\/span><\/p>/)
    expect(html).toContain('data-part="cta" data-kind="secondary" href="https://example.com/book"')
    expect((html.match(/data-photo=""/g) ?? []).length).toBe(1)
  })

  it('takes a real menu: forty rows', () => {
    expect((ROLES.offerings.slots.required.items as { max: number }).max).toBeGreaterThanOrEqual(40)
  })
})
