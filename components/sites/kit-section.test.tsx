// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { Closer as CopperCloser, Hero as CopperHero, Section as CopperSection } from './copper-armory-kit'
import { Closer as AlloyCloser, PageHead as AlloyHead, Section as AlloySection } from './alloy-kit'
import { KitPage } from './kit-section'

// LIVE-4638: the Copper Armory and Alloy kits name their sections and the parts an owner may move, but only on a kit page.
it('a Copper Armory page names its hero, sections and closer, and the parts inside them', () => {
  const html = renderToStaticMarkup(<KitPage page="about"><CopperHero title="Our Ethos" lede="Hand-coiled">x</CopperHero><CopperSection label="The story" title="Story">Body</CopperSection><CopperCloser line="Wear it for life." primary="Explore" primaryHref="#" /></KitPage>)
  expect(html).toContain('data-theme-section="kit-about-hero"')
  expect(html).toContain('data-theme-section="kit-about-the-story"')
  expect(html).toContain('data-theme-section="kit-about-closer"')
  for (const name of ['title', 'lede', 'actions', 'heading', 'line']) expect(html).toContain(`data-el="${name}"`)
  expect(html.match(/data-el-root/g)).toHaveLength(3)
})

it('an Alloy page does the same, with a section named by its title', () => {
  const html = renderToStaticMarkup(<KitPage page="home"><AlloyHead title="Book a Time" /><AlloySection title="The Shop">Body</AlloySection><AlloyCloser line="Made to last" primary="Shop" primaryHref="#" /></KitPage>)
  expect(html).toContain('data-theme-section="kit-home-head"')
  expect(html).toContain('data-theme-section="kit-home-the-shop"')
  expect(html).toContain('data-theme-section="kit-home-closer"')
})

it('outside a kit page (a Spotlight or a theme preview drawing the kit) nothing is named as a kit section', () => {
  const html = renderToStaticMarkup(<CopperSection label="Shop">Body</CopperSection>)
  expect(html).not.toContain('data-theme-section')
  expect(html).not.toContain('data-el-root')
})
