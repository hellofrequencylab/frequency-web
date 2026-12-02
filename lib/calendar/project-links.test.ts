import { describe, expect, it } from 'vitest'
import { classifyUrl, findProjectLinks } from './project-links'

// A real Deal's notes (Polly Manke, 2026-12-02), as the card intake wrote them.
const POLLY = `Phone: 440-769-0101
Email: info@heartcenterOH.com
Address: 8456 E. Washington St (above Kitchen & Bath Etc.), Chagrin Falls, OH 44023
Web: https://www.heartcenteroh.com and https://www.pollymanke.com
Socials: instagram.com/heartcenteroh, facebook.com/HeartCenterOH, youtube.com/@pollymankecoachingyoga2955, facebook.com/PollyMankeCoaching. LinkedIn icon on card.
- Heart Center full schedule (FitDegree): https://app.fitdegree.com/t/dashboard?f=891&co=814`

describe('findProjectLinks', () => {
  it('finds the website, every social, the email and the phone in card notes', () => {
    const links = findProjectLinks(POLLY)
    const by = (kind: string) => links.filter((l) => l.kind === kind)
    expect(by('website').map((l) => l.href)).toEqual(['https://www.heartcenteroh.com', 'https://www.pollymanke.com'])
    expect(by('instagram')).toEqual([{ href: 'https://instagram.com/heartcenteroh', kind: 'instagram', label: 'Instagram @heartcenteroh' }])
    expect(by('facebook').map((l) => l.href)).toEqual(['https://facebook.com/HeartCenterOH', 'https://facebook.com/PollyMankeCoaching'])
    expect(by('youtube')[0]).toMatchObject({ href: 'https://youtube.com/@pollymankecoachingyoga2955', label: 'YouTube @pollymankecoachingyoga2955' })
    expect(by('email')).toEqual([{ href: 'mailto:info@heartcenteroh.com', kind: 'email', label: 'info@heartcenteroh.com' }])
    expect(by('phone')).toEqual([{ href: 'tel:+14407690101', kind: 'phone', label: '440-769-0101' }])
    expect(links.some((l) => l.href.includes('fitdegree.com/t/dashboard?f=891&co=814'))).toBe(true)
    // The email's domain is not a second website, and the street address is not a link.
    expect(links.filter((l) => l.href.includes('heartcenteroh.com')).length).toBe(2)
    expect(links.some((l) => /Etc|Washington/i.test(l.href))).toBe(false)
  })

  it('names a claim link and a Frequency event, and keeps a saved link and its own label first', () => {
    const notes = '- Breath & Sound: 9 dates. Claim link: https://frequencylocal.com/events/claim/h9utWFld.\nSee frequencylocal.com/events/breath-sound'
    const links = findProjectLinks(notes, [{ url: 'https://frequencylocal.com/spaces/kevin-russell', label: 'His Space' }])
    expect(links[0]).toMatchObject({ label: 'His Space' })
    expect(links.find((l) => l.kind === 'claim')).toMatchObject({ href: 'https://frequencylocal.com/events/claim/h9utWFld', label: 'Claim link' })
    expect(links.find((l) => l.kind === 'event')).toMatchObject({ href: 'https://frequencylocal.com/events/breath-sound' })
  })

  it('reads an @handle only on a line that names its network, and drops repeats', () => {
    const links = findProjectLinks('Instagram: @revereimagery\nAlready a member: @kevinrussell\ninstagram.com/revereimagery')
    expect(links.map((l) => l.href)).toEqual(['https://instagram.com/revereimagery'])
  })

  it('finds nothing in plain words', () => {
    expect(findProjectLinks('Goal: coffee or call. Ste.102, e.g. next week.')).toEqual([])
    expect(findProjectLinks(null)).toEqual([])
  })
})

describe('classifyUrl', () => {
  it('calls a bare domain a website and a deeper page a link', () => {
    expect(classifyUrl('https://revereimagery.com/').kind).toBe('website')
    expect(classifyUrl('https://revereimagery.com/about').kind).toBe('link')
    expect(classifyUrl('https://www.linkedin.com/in/x').kind).toBe('linkedin')
  })
})
