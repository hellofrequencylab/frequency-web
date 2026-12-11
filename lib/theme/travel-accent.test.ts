import { describe, expect, it } from 'vitest'
import { contrastRatio } from '@/lib/spaces/accent'
import { TRAVEL_CSS } from '@/components/sites/travel-css'
import { websiteThemeVars } from '@/lib/sites/editor/theme'
import { travelKitEmail } from '@/lib/theme/travel-kit-email'
import { TRAVEL_OWNER_ACCENT_CSS, travelOwnerAccentVars } from './travel-accent'

describe('the owner accent on a Travel site (LIVE-3570)', () => {
  it('adds nothing for Lagoon or no accent, so the default page is the export', () => {
    expect(travelOwnerAccentVars(null)).toBeNull()
    expect(travelOwnerAccentVars('lagoon')).toBeNull()
    expect(travelOwnerAccentVars('#0b5a62')).toBeNull()
  })

  it('re-inks Coral and Gold with the design shades, by id or hex', () => {
    expect(travelOwnerAccentVars('coral')?.['--tv-owner-accent']).toBe('#A93320')
    expect(travelOwnerAccentVars('#E0A526')?.['--tv-owner-accent-night']).toBe('#F0BF52')
  })

  it('keeps any other hex readable on Day paper and the Night sea', () => {
    const v = travelOwnerAccentVars('#FFE066')!
    expect(contrastRatio(v['--tv-owner-accent']!, '#FAF4EC')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(v['--tv-owner-accent-night']!, '#0C2624')).toBeGreaterThanOrEqual(4.5)
  })

  it('reaches the live sheet, the website wrapper and the email', () => {
    expect(TRAVEL_CSS).toContain(TRAVEL_OWNER_ACCENT_CSS)
    expect((websiteThemeVars('Travel', 'coral') as Record<string, string>)['--tv-owner-accent']).toBe('#A93320')
    const brand = { name: 'Longtable', postalLine: 'x', siteUrl: 'https://example.com', unsubscribeUrl: 'https://example.com/u' }
    expect(travelKitEmail('event', 'day', { ...brand, accent: 'coral' }).html).toContain('#A93320')
    expect(travelKitEmail('event', 'day', brand).html).not.toContain('#A93320')
  })
})
