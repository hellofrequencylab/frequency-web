import { describe, expect, it, vi } from 'vitest'
import { boutiqueSpotlightHtml } from '@/components/spotlight/boutique-kit-layouts'
import { boutiqueSpacePage } from '@/lib/spotlight/boutique-space-page'
import { isBoutiqueKitLayout, spotlightLayoutsFor, spaceLooksFor } from '@/lib/spotlight/layouts'

// Boutique is held back as private until its release (LIVE-4282), so no slug may wear it yet; these tests open the gate for one.
vi.mock('@/lib/theme/site-style', async (orig) => {
  const real = await orig<typeof import('@/lib/theme/site-style')>()
  return { ...real, mayWearTheme: (theme: string, slug: string | null | undefined) => theme === 'boutique' && slug === 'linden-house' }
})

// THE BOUTIQUE SPOTLIGHT (LIVE-4281): Shear's six looks made public. Neutral studio doors, the Space's own logo or its initial,
// the real events only, and no client name, mark or link anywhere.
const prefs = { siteStyle: { theme: 'boutique' } }
const space = { slug: 'linden-house', name: 'Linden House', preferences: prefs } as unknown as Parameters<typeof boutiqueSpacePage>[0]
const EVENTS = [{ title: 'An evening of rest', href: 'https://frequencylocal.com/events/rest', startsAt: '2027-01-18T19:00:00Z', place: 'The studio' }]
const LOOKS = ['stack', 'card-wall', 'story', 'calendar-first', 'shop-front', 'profile'] as const

describe('Boutique Spotlight', () => {
  it('opens the studio’s doors, on the website when it has one', () => {
    const c = boutiqueSpacePage(space, null, 'https://frequencylocal.com', 'https://lindenhouse.example', EVENTS)
    expect(c).not.toBeNull()
    expect(c!.doors.book).toBe('https://frequencylocal.com/spaces/linden-house/book')
    expect(c!.doors.salon).toBe('https://lindenhouse.example/salon')
    expect(c!.doors.team).toBe('https://lindenhouse.example/team')
    expect(c!.doors.events).toBe('https://frequencylocal.com/spaces/linden-house/events')
    expect(boutiqueSpacePage({ ...space, slug: 'someone-else' }, null, 'https://frequencylocal.com', 'https://x.com')).toBeNull()
    expect(boutiqueSpacePage({ ...space, preferences: { siteStyle: { theme: 'shear' } } } as typeof space, null, 'https://frequencylocal.com', 'https://x.com')).toBeNull()
  })

  it('draws each look in the door style the design pairs it with', () => {
    const c = boutiqueSpacePage(space, 'A small studio.', 'https://frequencylocal.com', 'https://frequencylocal.com/spaces/linden-house', EVENTS)!
    const html = (l: (typeof LOOKS)[number]) => boutiqueSpotlightHtml(l, c)
    expect(html('stack')).toContain('btq-door--button is-first')
    expect(html('card-wall')).toContain('btq-door--card')
    expect(html('calendar-first')).toContain('btq-door--text')
    expect(html('profile')).toContain('btq-sp__avatar')
    expect(html('story')).toContain('btq-sp__story')
    expect(html('shop-front')).toContain('btq-sp__shop')
    expect(html('stack')).toContain('An evening of rest')
    expect(html('stack')).toContain('Next event')
    expect(html('calendar-first')).toContain('Jan')
  })

  it('wears the Space’s own logo, or its initial, never a theme mark', () => {
    const plain = boutiqueSpacePage(space, null, 'https://frequencylocal.com', 'https://lindenhouse.example')!
    expect(boutiqueSpotlightHtml('stack', plain)).toContain('<span class="btq-sp__mono" aria-hidden="true">L</span>')
    const logo = boutiqueSpacePage({ ...space, brandLogoUrl: 'https://cdn.example/logo.png' }, null, 'https://frequencylocal.com', 'https://lindenhouse.example')!
    expect(boutiqueSpotlightHtml('stack', logo)).toContain('src="https://cdn.example/logo.png"')
  })

  it('names no real studio, person, mark or booking site', () => {
    const c = boutiqueSpacePage(space, null, 'https://frequencylocal.com', 'https://lindenhouse.example', EVENTS)!
    for (const look of LOOKS) {
      expect(boutiqueSpotlightHtml(look, c), look).not.toMatch(/karma|shear|glossgenius|wixstatic|sharla|collective|gathering|healing|\/sites\/shear\//i)
    }
  })

  it('leaves out the ticket and says what is coming when nothing is on the calendar', () => {
    const c = boutiqueSpacePage(space, null, 'https://frequencylocal.com', 'https://frequencylocal.com/spaces/linden-house', [])!
    expect(boutiqueSpotlightHtml('stack', c)).not.toContain('btq-sp__feature')
    expect(boutiqueSpotlightHtml('calendar-first', c)).toContain('New dates are on the way')
  })

  it('offers its six looks to a Space on the theme, never to a member Spotlight', () => {
    expect(spotlightLayoutsFor('boutique').every((l) => isBoutiqueKitLayout(l.id))).toBe(true)
    expect(spotlightLayoutsFor('boutique')).toHaveLength(6)
    expect(spaceLooksFor('boutique')).toHaveLength(6)
  })
})
