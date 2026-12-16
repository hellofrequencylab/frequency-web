import { describe, expect, it } from 'vitest'
import { CELESTIAL_EMAIL_TYPES, celestialKitEmail } from './celestial-kit-email'

// The public Celestial letters (LIVE-4342): every type renders email-safe, in the Space's own name, with none of the private
// Celestial Table program's words (its badge, feasts, moon notes or Program line).
const BRAND = { name: 'The Long Table', postalLine: '1 Main St', siteUrl: 'https://table.example', unsubscribeUrl: 'https://table.example/u' }
const PRIVATE = /Celestial Table|celestial-table-badge|feast|moon|Frequency Program|Encinitas/i

describe('Celestial kit emails', () => {
  it.each(CELESTIAL_EMAIL_TYPES)('%s renders in the Space’s name and carries no private words', (type) => {
    const e = celestialKitEmail(type, BRAND)
    expect(e.subject.length).toBeGreaterThan(3)
    expect(e.html).toContain('The Long Table')
    expect(e.html).not.toMatch(PRIVATE)
    expect(e.text).not.toMatch(PRIVATE)
    expect(e.html).not.toMatch(/var\(--|—/)
  })
  it('wears the gilt unless a send names its season', () => {
    expect(celestialKitEmail('event', BRAND).html).toContain('#896119')
    expect(celestialKitEmail('event', BRAND, { season: 'spring' }).html).toContain('#4D6B3C')
  })
})
