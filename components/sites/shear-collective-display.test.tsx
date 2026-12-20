import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { Config, Data } from '@/lib/page-editor/types'
import { collectiveDisplay } from './shear-collective-display'

vi.mock('@/components/page-editor/blocks/role-forms', () => ({
  RoleContactForm: ({ slug }: { slug: string }) => <form data-space={slug} />,
}))

const config: Config = { components: {
  RoleMembership: { render: () => <p>Membership</p> },
  RoleStatement: { render: () => <p>Comparison</p> },
} }
const hero = { type: 'RoleHero', props: { id: 'intro', variant: 'minimal', image: '/room.jpg' } }
const plan = { type: 'RoleMembership', props: { id: 'plan' } }
const comparison = { type: 'RoleStatement', props: { id: 'comparison' } }

describe('Published Collective pages', () => {
  it('replaces the specific rental list in place and preserves other links and the original document', () => {
    const original: Config = { components: { RoleOfferings:{ render:()=> <div>Other offering</div> } } }
    const doc: Data = { root:{},content:[
      {type:'RoleHero',props:{id:'hc-rooms-0',primaryHref:'~/collective',secondaryHref:'~/memberships'}},
      {type:'RoleOfferings',props:{id:'hc-rooms-1'}},
      {type:'RoleCta',props:{id:'hc-rooms-5',primaryHref:'~/collective'}},
    ] }
    const result = collectiveDisplay({slug:'rooms',doc},original,<section id="reserve">Schedule</section>)
    const Section = result.config.components.RoleOfferings.render
    expect(result.page.doc.content[0].props).toMatchObject({primaryHref:'#reserve',secondaryHref:'~/memberships'})
    expect(result.page.doc.content[2].props.primaryHref).toBe('#reserve')
    expect(renderToStaticMarkup(<Section id="hc-rooms-1"/>)).toContain('Schedule')
    expect(renderToStaticMarkup(<Section id="other"/>)).toContain('Other offering')
    expect(doc.content[0].props.primaryHref).toBe('~/collective')
  })
  it('places sessions under the practitioner hero and keeps a single fallback when the editor changes', () => {
    const registry: Config = { components: { RoleHero: { render: () => <h1>Practitioners</h1> } } }
    const doc: Data = { root: {}, content: [hero] }
    const section = <section id="sessions">Book</section>
    const result = collectiveDisplay({ slug: 'practitioners', doc }, registry, section)
    const Hero = result.config.components.RoleHero.render
    expect(renderToStaticMarkup(<Hero id="intro" />)).toBe('<h1>Practitioners</h1><section id="sessions">Book</section>')
    expect(result.standalone).toBeNull()
    expect(result.page.doc.content[0].props.primaryHref).toBe('#sessions')
    expect(collectiveDisplay({ slug: 'rooms', doc }, registry, section).standalone).toBe(section)
    expect(collectiveDisplay({ slug: 'practitioners', doc }, registry).config).toBe(registry)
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
