import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Data } from '@/lib/page-editor/types'
import { WebsiteDocument } from './website-document'
import { ROLE_CSS_CHUNKS } from './role-blocks-css'
const ROLE_BLOCKS_CSS = Object.values(ROLE_CSS_CHUNKS).join('\n')

// A role block draws through the real role renderer elsewhere; here a stand-in draws the Hero's h1 the way roles.tsx does.
vi.mock('@/lib/page-editor/block-render', () => ({ BlockRender: ({ data }: { data: Data }) => <div>{data.content.map((b) => b.type === 'RoleHero' && b.props.title ? <h1 key={b.props.id}>{b.props.title}</h1> : <h2 key={b.props.id}>{b.props.title}</h2>)}</div> }))
const links = { origin: 'https://frequency.example', slug: 'shear', siteBase: '', pages: ['home'], contactHref: null, bookHref: null, email: null }
const draw = (content: Data['content']) => renderToStaticMarkup(<WebsiteDocument doc={{ root: {}, content }} theme="Menswork" config={{ components: {} }} live={{ events: [], circles: [], journeys: [] }} links={links} origin={links.origin} title="Spa and body" metadata={{}} />)
const h1s = (html: string) => html.match(/<h1[\s>]/g)?.length ?? 0

describe('one h1 on a page that opens with a role Hero (LIVE-3908)', () => {
  it('lets the Hero own the h1, with no hidden page title beside it', () => {
    const html = draw([{ type: 'RoleHero', props: { id: 'hero', title: 'Rest, *all the way down.*' } }, { type: 'RoleOfferings', props: { id: 'menu', title: 'For the crown.' } }])
    expect(h1s(html)).toBe(1)
    expect(html).not.toContain('class="sr-only"')
  })

  it('still names the page when it opens with anything else, or with a Hero that has no heading', () => {
    expect(h1s(draw([{ type: 'RoleStory', props: { id: 'story', title: 'Good karma.' } }]))).toBe(1)
    expect(draw([{ type: 'RoleHero', props: { id: 'hero', title: '' } }])).toContain('class="sr-only"')
  })
})

describe('role layouts leave no holes (LIVE-3908)', () => {
  it('lets the last photo of an even mosaic take the rest of its row', () => {
    expect(ROLE_BLOCKS_CSS).toContain('[data-role="gallery"][data-variant="mosaic"] [data-part="list"]:has(> [data-part="item"]:last-child:nth-child(even)) > [data-part="item"]:last-child{grid-column:span 2}')
  })
  it('sets two or four step cards in two columns, not three', () => {
    expect(ROLE_BLOCKS_CSS).toContain('[data-role="steps"][data-variant="grid"] [data-part="list"]:has(> :nth-child(2):last-child){grid-template-columns:repeat(2,minmax(0,1fr))}')
    expect(ROLE_BLOCKS_CSS).toContain('[data-role="steps"][data-variant="grid"] [data-part="list"]:has(> :nth-child(4):last-child){grid-template-columns:repeat(2,minmax(0,1fr))}')
  })
})

describe('a wide mosaic keeps its rows even (LIVE-3908)', () => {
  it('sets equal rows beside the lead photo and lets each smaller photo fill its cell', () => {
    expect(ROLE_BLOCKS_CSS).toContain('[data-role="gallery"][data-variant="mosaic"] [data-part="list"]{grid-auto-rows:1fr}')
    expect(ROLE_BLOCKS_CSS).toContain('[data-role="gallery"][data-variant="mosaic"] [data-part="item"]:not(:first-child) [data-part="media"]{aspect-ratio:auto;height:100%;min-height:9rem}')
  })
})

describe('a lone plan card lines up with its heading on Shear (LIVE-3908)', () => {
  it('sits at the start of the row, under the left-aligned heading, not in the middle', async () => {
    const { SHEAR_CSS } = await import('./shear-css')
    expect(SHEAR_CSS).toContain('[data-role="membership"]:not([data-variant="spotlight"]) [data-part="list"]:has(> [data-part="item"]:only-child){grid-template-columns:minmax(0,30rem);justify-content:start}')
  })
})
