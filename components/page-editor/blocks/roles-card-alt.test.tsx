import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { rolesComponents } from './roles'
import { ROLES } from '@/lib/blocks/roles/roles'

type Cfg = { render: (p: Record<string, unknown>) => React.ReactNode; fields: Record<string, { arrayFields?: Record<string, unknown> }> }
const cfg = (id: 'offerings' | 'library' | 'chapters') => rolesComponents[ROLES[id].type] as unknown as Cfg
const draw = (id: 'offerings' | 'library' | 'chapters', props: Record<string, unknown>) => renderToStaticMarkup(<>{cfg(id).render({ id: 'b', ...props })}</>)

// LIVE-3914: offerings, library and chapter cards could not be given a photo description, so every photo on them read as
// decoration (Shear Karma's three home cards had empty alt text).
describe('card photos carry a description (LIVE-3914)', () => {
  it('offers the Photo description field on each card', () => {
    for (const id of ['offerings', 'library', 'chapters'] as const) expect(cfg(id).fields.items.arrayFields).toHaveProperty('alt')
  })
  it('draws the description on a plain offering, a library card and a chapter', () => {
    expect(draw('offerings', { variant: 'grid', items: [{ title: 'Scalp spa', image: 'https://x.test/a.jpg', alt: 'Crystals on a wooden table' }] })).toContain('alt="Crystals on a wooden table"')
    expect(draw('library', { items: [{ title: 'Notes', image: 'https://x.test/b.jpg', alt: 'An open journal' }] })).toContain('alt="An open journal"')
    expect(draw('chapters', { items: [{ name: 'Carlsbad', image: 'https://x.test/c.jpg', alt: 'The studio door' }] })).toContain('alt="The studio door"')
  })
})
