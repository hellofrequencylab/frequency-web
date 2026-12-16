import { describe, expect, it } from 'vitest'
import { COWORK_EMAIL_TYPES, coworkKitEmail } from '@/lib/theme/cowork-kit-email'

const brand = { name: 'Paper & Pine', postalLine: '123 Main St, Encinitas, CA', siteUrl: 'https://pp.example', unsubscribeUrl: 'https://pp.example/u' }

describe('Co-Work emails (LIVE-4285)', () => {
  it.each(COWORK_EMAIL_TYPES)('%s carries the Space name and nothing of Meld', (type) => {
    const m = coworkKitEmail(type, brand)
    expect(m.html).toContain('Paper &amp; Pine')
    expect(`${m.html}\n${m.text}\n${m.subject}`).not.toMatch(/meld|cornerstone|business branch|lockup\.png/i)
    expect(m.html).not.toMatch(/var\(--/)
  })

  it('paints the button in the picked accent family', () => {
    expect(coworkKitEmail('welcome', brand).html).toContain('bgcolor="#B4471F"')
    expect(coworkKitEmail('welcome', { ...brand, accent: 'sea' }).html).toContain('bgcolor="#1F6F6B"')
  })

  it('takes the real facts a send hands in', () => {
    const m = coworkKitEmail('event', brand, { title: 'Tuesday table at the library', date: '2027-01-05T17:00:00Z', ctaUrl: 'https://pp.example/e' })
    expect(m.subject).toBe('Tuesday table at the library')
    expect(m.html).toContain('href="https://pp.example/e"')
  })
})
