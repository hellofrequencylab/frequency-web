import { describe, expect, it } from 'vitest'
import { overlaySpaceOnKit, spaceHero } from './space-kit-page'
import { newWorldKitSpotlightContent } from './new-world-kit-content'
import { servicesKitSpotlightContent } from './services-kit-content'

const facts = { slug: 'launch-audit-studio', name: 'Launch Audit Studio', links: [], button: null }

describe('a live themed Spotlight hero says the Space\'s own words (LIVE-3343)', () => {
  it('drops the New World template hero for the Space\'s line and town', () => {
    const c = overlaySpaceOnKit(newWorldKitSpotlightContent('general', { name: 'Launch Audit Studio', sample: false }), { ...facts, tagline: 'Breathwork in Encinitas', place: 'Encinitas' })
    expect(c.hero).toMatchObject({ eyebrow: 'Encinitas', title: 'Breathwork in Encinitas', em: '', body: '' })
    expect(JSON.stringify(c.hero)).not.toMatch(/Say what happens here|Your City|This is the template/)
  })
  it('never shows a kit\'s sample business, and sets a long line under the name', () => {
    const line = 'Weekly breathwork classes and 1:1 sound healing sessions in Encinitas.'
    const c = overlaySpaceOnKit(servicesKitSpotlightContent('general', { name: 'Launch Audit Studio', sample: false }), { ...facts, tagline: line })
    expect(c.hero).toMatchObject({ eyebrow: '', title: 'Launch Audit Studio', em: '', body: line })
    expect(JSON.stringify(c.hero)).not.toMatch(/Good work|done right/)
  })
  it('falls back to the name with nothing invented when the Space has no line yet', () => {
    expect(spaceHero({ eyebrow: 'Your street · Your City', title: 'Say what happens here', em: 'and who it is for.', body: 'This is the template.' }, { name: 'N', tagline: null })).toEqual({ eyebrow: '', title: 'N', em: '', body: '' })
    expect(spaceHero({ eyebrow: 'x', title: 'y', em: 'z' }, { name: 'N', tagline: 'Short line' })).toEqual({ eyebrow: '', title: 'Short line', em: '' })
  })
})
