import { describe, expect, it, vi } from 'vitest'
vi.mock('@/components/sites/meld-fonts', () => ({ MELD_FONT_CLASS: 'meld-fonts' }))
import { coworkSpotlightHtml } from '@/components/spotlight/cowork-kit-layouts'
import { coworkSpacePage } from '@/lib/spotlight/cowork-space-page'
import { spaceLayoutId, spaceLooksFor, asSpotlightLayoutId } from '@/lib/spotlight/layouts'
import { themeOfLayout } from '@/lib/spotlight/space-accent'

const LOOKS = ['stack', 'card-wall', 'story', 'calendar-first', 'shop-front', 'profile'] as const
const content = { name: 'Paper & Pine', tagline: 'Coworking in Leucadia', logo: null, doors: { home: 'https://pp.example', find: 'https://pp.example/find', ways: 'https://pp.example/ways', join: 'https://pp.example/join', host: 'https://pp.example/host', start: 'https://pp.example/host', ask: 'https://pp.example/find#ask' }, events: [] }

describe('Co-Work Spotlight (LIVE-4284)', () => {
  it('offers the six looks for a Space, never a member Spotlight', () => {
    expect(spaceLooksFor('cowork').map((l) => l.look)).toEqual([...LOOKS])
    expect(spaceLayoutId('cowork', 'story')).toBe('cowork-kit:story')
    expect(asSpotlightLayoutId('cowork-kit:stack')).toBeNull()
    expect(themeOfLayout('cowork-kit:stack')).toBe('cowork')
  })

  it.each(LOOKS)('the %s look carries nothing of Meld and every door resolves', (look) => {
    const html = coworkSpotlightHtml(look, content)
    expect(html).not.toMatch(/meld|cornerstone|frequency’s business/i)
    expect(html).not.toMatch(/href="(?!https:\/\/pp\.example)/)
    if (look !== 'story') expect(html).toContain('Paper &amp; Pine')
  })

  it('shows the logo when there is one, the first letter when not', () => {
    expect(coworkSpotlightHtml('stack', content)).toContain('<span class="cw-initial" aria-hidden="true">P</span>')
    expect(coworkSpotlightHtml('stack', { ...content, logo: 'https://img.example/l.png' })).toContain('<img src="https://img.example/l.png"')
  })

  it('draws real gatherings on Calendar first', () => {
    const html = coworkSpotlightHtml('calendar-first', { ...content, events: [{ title: 'Tuesday table', href: 'https://pp.example/e', startsAt: '2027-01-05T17:00:00Z', town: null }] })
    expect(html).toContain('Tuesday table')
    expect(html).toContain('Coming up')
  })

  it('only answers for a Space wearing Co-Work', () => {
    const space = { slug: 'pp', name: 'Paper & Pine', brandName: null, brandLogoUrl: null, preferences: { siteStyle: { theme: 'meld' } } }
    expect(coworkSpacePage(space as never, null, 'https://app.example', 'https://app.example/spaces/pp')).toBeNull()
  })
})
