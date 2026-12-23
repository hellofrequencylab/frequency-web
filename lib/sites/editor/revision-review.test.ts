import { describe, expect, it } from 'vitest'
import { checkDraftLinks, sectionChanges } from './revision-review'
import type { WebsiteSnapshot } from './state'

const links = { origin: 'https://app.example.test', siteBase: '', slug: 'studio', pages: ['retired'], bookHref: '/book', contactHref: null, email: null }
function snapshot(title: string, urls: string[]) {
  return { theme: 'DAWN', pages: [{ slug: 'home', label: 'Home', doc: {
    root: { props: { websiteLayout: { hero: { desktop: { anchor: 'start' } } } } },
    content: [{ type: 'Grid', props: { id: 'hero', title, items: urls.map(href => ({ href })) } }],
  } }] } as unknown as WebsiteSnapshot
}

describe('website publishing review', () => {
  it('compares section previews by stable id, including removal, without mutating the snapshots', () => {
    const before = snapshot('Welcome', [])
    const after = snapshot('Studio', [])
    expect(sectionChanges(after, before)).toMatchObject([{ id: 'hero', change: 'Edited', a:{preview:'Welcome'}, b:{preview:'Studio'} }])
    expect(sectionChanges(after, null)[0].change).toBe('Added')
    expect(sectionChanges(before, before)).toEqual([])
    after.pages = []
    expect(sectionChanges(after, before)[0].change).toBe('Removed')
  })
  it('walks nested items against current draft routes, recognises reserved routes, and never echoes tokens', () => {
    const draft = snapshot('Studio', ['~/retired?token=private', '~/book', '#start', '#missing', 'https://another.example.test', 'javascript:alert(1)', '//unsafe.example.test', '~/events/studio', 'https://owner.example.test/dead'])
    const review = checkDraftLinks(draft, links, 'owner.example.test')
    expect(review.checked).toBe(9)
    expect(review.failures).toHaveLength(5)
    expect(JSON.stringify(review)).not.toContain('private')
  })
})
