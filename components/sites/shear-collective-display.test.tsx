import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { Config, Data } from '@/lib/page-editor/types'
import { collectiveDisplay } from './shear-collective-display'

vi.mock('@/components/page-editor/blocks/role-forms', () => ({
  RoleContactForm: ({ slug }: { slug: string }) => <form data-space={slug} />,
}))

const config: Config = { components: {
  RoleHero: { render: props => <h1>{props.id}</h1> },
  RoleOfferings: { render: props => <div>{props.id}</div> },
  RoleMembership: { render: () => <p>Membership</p> },
  RoleStatement: { render: () => <p>Comparison</p> },
} }
const hero = { type: 'RoleHero', props: { id: 'intro', variant: 'minimal', image: '/room.jpg' } }
const plan = { type: 'RoleMembership', props: { id: 'plan' } }
const comparison = { type: 'RoleStatement', props: { id: 'comparison' } }

describe('Published Collective pages', () => {
  it('shows home booking once after the cards and links both the welcome and the closing invitation', () => {
    const action = { primaryLabel: 'Book a session', primaryHref: '~/practitioners' }
    const intro = { ...hero, props: { ...hero.props, ...action } }
    const cards = { type: 'RoleOfferings', props: { id: 'paths', variant: 'cards' } }
    const story = { type: 'RoleStory', props: { id: 'visit', ...action, secondaryHref: '~/visit' } }
    const doc: Data = { root: {}, content: [intro, cards, story] }
    const result = collectiveDisplay({ slug: 'home', doc }, config, <section id="appointments" />)
    const Hero = result.config.components.RoleHero.render
    const Offerings = result.config.components.RoleOfferings.render
    expect(renderToStaticMarkup(<><Hero id="intro" /><Offerings id="paths" /><Offerings id="other" /></>))
      .toBe('<h1>intro</h1><div>paths</div><section id="appointments"></section><div>other</div>')
    expect(result.page.doc.content[0].props.primaryHref).toBe('#appointments')
    expect(result.page.doc.content[2].props).toMatchObject({ primaryHref: '#appointments', secondaryHref: '~/visit' })
    expect(story.props.primaryHref).toBe('~/practitioners')
    expect(collectiveDisplay({ slug: 'home', doc }, config, null).page.doc).toBe(doc)
  })

  it('keeps the picker and shortcut when the home cards are removed', () => {
    const intro = { ...hero, props: { ...hero.props, primaryLabel: 'Book a session', primaryHref: '~/practitioners', secondaryHref: '~/gatherings' } }
    const doc: Data = { root: {}, content: [intro, { ...hero, props: { id: 'later' } }] }
    const result = collectiveDisplay({ slug: 'home', doc }, config, <section id="appointments" />)
    const Hero = result.config.components.RoleHero.render
    expect(renderToStaticMarkup(<><Hero id="intro" /><Hero id="later" /></>))
      .toBe('<h1>intro</h1><section id="appointments"></section><h1>later</h1>')
    expect(result.page.doc.content[0].props).toMatchObject({ primaryHref: '#appointments', secondaryHref: '~/gatherings', image: hero.props.image })
    expect(intro.props.primaryHref).toBe('~/practitioners')
    expect(collectiveDisplay({ slug: 'home', doc }, config, null)).toEqual({ page: { slug: 'home', doc }, config })
    expect(collectiveDisplay({ slug: 'practitioners', doc }, config, <section />).config).toBe(config)
  })

  it('preserves a custom home action and does not create a dead booking link without a hero renderer', () => {
    const intro = { ...hero, props: { ...hero.props, primaryLabel: 'Meet the team', primaryHref: '~/practitioners' } }
    const page = { slug: 'home', doc: { root: {}, content: [intro] } }
    expect(collectiveDisplay(page, config, <section />).page).toBe(page)
    const book = { ...intro, props: { ...intro.props, primaryLabel: 'Book a session' } }
    const missing = { ...page, doc: { root: {}, content: [book] } }
    expect(collectiveDisplay(missing, { components: {} }, <section />).page).toBe(missing)
  })

  it('keeps authored links and anchors and never changes the saved document or editor registry', () => {
    const doc: Data = {
      root: { props: { websiteLayout: { plan: { desktop: { anchor: 'rates' } } } } },
      content: [{ ...hero, props: { ...hero.props, primaryHref: '/visit', primaryLabel: 'Visit' } }, plan],
    }
    const result = collectiveDisplay({ slug: 'memberships', doc }, config)
    expect(result.page.doc.content[0].props).toMatchObject({ primaryHref: '/visit', secondaryHref: '#practice', variant: 'split' })
    expect(result.page.doc.root.props?.websiteLayout.plan.desktop.anchor).toBe('rates')
    expect(doc.content[0].props).toMatchObject({ variant: 'minimal' })
    expect(doc.content[0].props.secondaryHref).toBeUndefined()
    expect(result.config.components.RoleMembership).not.toBe(config.components.RoleMembership)
  })

  it('shows one setup inquiry after the comparison, without the partner tools', () => {
    const doc: Data = { root: {}, content: [hero, plan, comparison, { ...comparison, props: { id: 'other' } }] }
    const result = collectiveDisplay({ slug: 'memberships', doc }, config)
    const Statement = result.config.components.RoleStatement.render
    const html = renderToStaticMarkup(<><Statement id="comparison" /><Statement id="other" /></>)
    expect(result.page.doc.content[0].props.primaryHref).toBe('#member-rates')
    expect(result.page.doc.root.props?.websiteLayout.plan.desktop.anchor).toBe('member-rates')
    expect(html.match(/id="practice"/g)).toHaveLength(1)
    expect(html).toContain('data-space="shearkarma"')
    expect(html).not.toMatch(/partner earnings|wholesale|\/admin|20%|25%/i)
  })

  it.each([['rooms', 'RoleOfferings'], ['practitioners', 'RolePeople'], ['gatherings', 'RoleGatherings'],
    ['collective', 'RoleContact'], ['visit', 'RoleContact'], ['shop', 'RoleOfferings'], ['workshops', 'RoleStory']])(
    'restores the photograph and targets the right block on %s', (slug, type) => {
      const doc: Data = { root: {}, content: [hero, { type, props: { id: 'section' } }] }
      const result = collectiveDisplay({ slug, doc }, config)
      const props = result.page.doc.content[0].props
      expect(props.variant).toBe(['visit', 'workshops'].includes(slug) ? 'full' : 'split')
      expect(props.image).toBe(hero.props.image)
      expect(props.primaryHref).toBe('#' + result.page.doc.root.props?.websiteLayout.section.desktop.anchor)
      expect(result.config).toBe(config)
    })

  it('leaves other pages alone and makes no links for missing sections', () => {
    const doc: Data = { root: {}, content: [hero] }
    expect(collectiveDisplay({ slug: 'home', doc }, config).page.doc).toBe(doc)
    const result = collectiveDisplay({ slug: 'memberships', doc }, config)
    expect(result.config).toBe(config)
    expect(result.page.doc.content[0].props.primaryHref).toBeUndefined()
    expect(result.page.doc.content[0].props.secondaryHref).toBeUndefined()
  })
})
