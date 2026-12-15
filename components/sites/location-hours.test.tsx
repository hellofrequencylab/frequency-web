import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { rolesComponents } from '@/components/page-editor/blocks/roles'
import { ROLES } from '@/lib/blocks/roles/roles'
import { ROLE_CSS_CHUNKS } from './role-blocks-css'

const CSS = Object.values(ROLE_CSS_CHUNKS).join('\n')
const Locations = rolesComponents[ROLES.locations.type]
const hours = 'Monday 1 to 6\nTuesday and Wednesday 10 to 7\nClosed Sunday'
const metadata = { space: { spaceId: 'sp1', profile: { address: '2810 Pio Pico Dr', hours } } }
const draw = () => renderToStaticMarkup(<>{(Locations.render as (p: Record<string, unknown>) => React.ReactNode)({ id: 'visit', title: 'Visit', puck: { metadata } })}</>)

describe('a Space\'s hours keep one day per line (LIVE-3911)', () => {
  it('passes the owner\'s line breaks through to the hours value', () => {
    const html = draw()
    expect(html).toContain('Monday 1 to 6\nTuesday and Wednesday 10 to 7\nClosed Sunday')
    expect(html).not.toContain('Monday 1 to 6 · Tuesday')
  })
  it('lets the value keep those breaks on every theme', () => {
    expect(CSS).toContain('[data-role="locations"] [data-part="value"]{color:var(--c-text);white-space:pre-line}')
  })
})
