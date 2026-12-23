import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { collectionsComponents } from '@/components/page-editor/blocks/collections'
import { nextWebsiteState, publishedWebsitePage, type WebsiteSnapshot } from '@/lib/sites/editor/state'
import { WebsiteDocument } from './website-document'

const first = '00000000-0000-4000-8000-000000000001'
const second = '00000000-0000-4000-8000-000000000002'

function draft(version: string, product: string): WebsiteSnapshot {
  return {
    theme: 'Menswork',
    pages: [{
      slug: 'home', label: 'Home', comments: [], seo: { title: '', description: '' },
      doc: { root: {}, content: [
        { type: 'FeatureGrid', props: { id: 'items', source: 'custom', items: [
          { title: version + ' workshop', href: '~/events/' + version },
          { title: version + ' mug', href: '~/shop/' + product },
          { title: version + ' session', href: '~/book' },
        ] } },
      ] },
    }],
  }
}

describe('Website destination parity', () => {
  it.each(['/sites/sample-studio', ''])('keeps item links on the website at base "%s" across revisions', (base) => {
    const before = draft('winter', first)
    const after = draft('spring', second)
    const current = nextWebsiteState({ v: 1, revision: 0, draft: before, versions: [], published: null }, before, true, 'Owner')
    const saved = nextWebsiteState(current, after, false, 'Owner')
    const committed = nextWebsiteState(saved, after, true, 'Owner')
    const pageOf = (websiteEditor: typeof saved) => publishedWebsitePage({ websiteEditor, siteStyle: { theme: 'bold' } }, 'home')!
    const links = {
      origin: 'https://app.example.test', slug: 'sample-studio', siteBase: base, pages: ['home'],
      bookHref: base + '/book', contactHref: null, email: null,
    }
    const render = (page: WebsiteSnapshot['pages'][number], editing = false) => renderToStaticMarkup(
      <WebsiteDocument title="Home" doc={page.doc} theme="Menswork" config={{ components: collectionsComponents }}
        live={{ events: [], circles: [], journeys: [] }} origin={links.origin} links={links}
        wrapSection={editing ? (node, indexes) => <section key={indexes[0]}>{node}</section> : undefined} />,
    )
    for (const html of [render(saved.draft.pages[0], true), render(saved.draft.pages[0]), render(pageOf(committed))]) {
      expect(html).toContain('spring workshop')
      expect(html).toContain('spring mug')
      expect(html).toContain('spring session')
      for (const path of ['/events/spring', '/shop/' + second, '/book']) expect(html).toContain('href="' + base + path + '"')
    }
    const original = render(pageOf(saved))
    expect(original).toContain('winter workshop')
    expect(original).not.toContain('spring')
    expect(original).toContain('href="' + base + '/shop/' + first + '"')
    expect(saved.draft).toEqual(after)
  })
})
