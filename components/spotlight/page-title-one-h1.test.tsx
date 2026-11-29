import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { MINDLESS_KIT_LAYOUTS, MindlessKitSpotlightLayout } from './mindless-kit-layouts'
import { NEW_WORLD_KIT_LAYOUTS, NewWorldKitSpotlightLayout } from './new-world-kit-layouts'
import { MINDLESS_SPOTLIGHT_KIT_IDS, mindlessKitSpotlightContent } from '@/lib/spotlight/mindless-kit-content'
import { newWorldKitSpotlightContent, newWorldProfilePageContent } from '@/lib/spotlight/new-world-kit-content'
import { newWorldBlocks } from '@/components/page-editor/blocks/new-world'

// SCAN-1032 (public route-family pass, 2026-11-29): a page has one h1 and it names the page. On production the
// Mindless Stack Spotlight and the New World Profile Spotlight had none, and every hq page under the Space chrome
// had two (the chrome's Space name and the New World block headline).

const strip = (html: string) => html.replace(/<style>[\s\S]*?<\/style>/g, '')
const h1s = (html: string) => strip(html).match(/<h1[\s>][\s\S]*?<\/h1>/g) ?? []

describe('one h1 on every Mindless and New World Spotlight layout', () => {
  it('Mindless: every layout of every kit draws exactly one h1', () => {
    for (const kit of MINDLESS_SPOTLIGHT_KIT_IDS) {
      const c = mindlessKitSpotlightContent(kit)
      for (const { id } of MINDLESS_KIT_LAYOUTS) {
        const html = renderToStaticMarkup(<MindlessKitSpotlightLayout layout={id} content={c} />)
        expect(h1s(html), `${kit} ${id}`).toHaveLength(1)
      }
    }
  })

  it('New World: every layout draws exactly one h1, the Profile one naming the owner', () => {
    const general = newWorldKitSpotlightContent('general', { name: 'Tide House', sample: false })
    const profile = newWorldProfilePageContent({ name: 'Tide House', tagline: 'Sound baths', about: null, portrait: null, cover: null, links: [] })
    for (const { id } of NEW_WORLD_KIT_LAYOUTS) {
      const c = id === 'new-world-kit:profile' ? profile : general
      const html = renderToStaticMarkup(<NewWorldKitSpotlightLayout layout={id} content={c} />)
      expect(h1s(html), id).toHaveLength(1)
    }
    const html = renderToStaticMarkup(<NewWorldKitSpotlightLayout layout="new-world-kit:profile" content={profile} />)
    expect(h1s(html)[0]).toContain('Tide House')
  })
})

describe('a New World block headline under the Space chrome is not a second h1', () => {
  const links = { origin: 'https://frequency.example', slug: 'hq', siteBase: '', pages: ['home'], contactHref: '/contact', bookHref: null, email: null }
  const draw = (type: string, titleOwned: boolean) => {
    const cfg = newWorldBlocks[type]
    const metadata = { links, space: {}, ...(titleOwned ? { titleOwned: true } : {}) }
    const el = (cfg.render as (p: Record<string, unknown>) => React.ReactNode)({ ...cfg.defaultProps, id: 'x', puck: { metadata } })
    return renderToStaticMarkup(<>{el}</>)
  }

  for (const type of ['NewWorldHero', 'NewWorldPageHead', 'NewWorldAboutHero', 'NewWorldBook']) {
    it(`${type}: h1 on a website, h2[data-page-title] under the chrome`, () => {
      expect(h1s(draw(type, false)), type).toHaveLength(1)
      const owned = draw(type, true)
      expect(h1s(owned), type).toHaveLength(0)
      expect(owned).toMatch(/<h2 data-page-title=""/)
    })
  }

  it('SpaceLanding marks the title as owned only off a website, and the stepped-down headline keeps the h1 size', () => {
    const landing = readFileSync('components/spaces/space-landing.tsx', 'utf8')
    expect(landing).toContain('...(site ? {} : { titleOwned: true })')
    const css = readFileSync('app/themes/frequency/space-page.css', 'utf8')
    expect(css).toMatch(/@layer base \{\s*\[data-design="frequency"\] h2\[data-page-title\] \{\s*font-size: var\(--fq-text-h1\);\s*line-height: var\(--fq-lh-h1\);\s*letter-spacing: var\(--fq-track-h1\);/)
  })
})
