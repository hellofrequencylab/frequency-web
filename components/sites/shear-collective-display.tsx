import type { Config, Data } from '@/lib/page-editor/types'
import { cleanSectionAnchor, patchSectionBase } from '@/lib/sites/editor/state'
import type { ReactNode } from 'react'
import { ShearPractice } from './shear-practice'

// A display projection for the published Collective only. Keep the editor's
// content, links and live sections. Never mutate its registry or saved pages.
const destinations: Record<string, [string, string, string]> = {
  practitioners: ['RolePeople', 'people', 'Find a practitioner'],
  gatherings: ['RoleGatherings', 'dates', 'See upcoming dates'],
  workshops: ['RoleStory', 'workshop', 'Explore workshops'],
  rooms: ['RoleOfferings', 'rentals', 'Compare rooms'],
  memberships: ['RoleMembership', 'member-rates', 'See member rates'],
  shop: ['RoleOfferings', 'offerings', 'Browse the shop'],
  collective: ['RoleContact', 'request', 'Send a request'],
  visit: ['RoleContact', 'write', 'Write to us'],
}

export function collectiveDisplay<T extends { slug: string; doc: Data }>(page: T, registry: Config, bookingSection?: ReactNode) {
  const { slug } = page
  let { doc } = page
  let config = registry
  const target = Object.hasOwn(destinations, slug) ? destinations[slug] : null
  const hero = doc.content.find(block => block.type === 'RoleHero')
  if (!target || !hero) return { page, config, standalone: bookingSection }
  const [kind, defaultAnchor, action] = target
  const section = doc.content.find(block => block.type === kind)
  const id = section?.props.id
  const anchor = id && (cleanSectionAnchor(doc.root.props?.websiteLayout?.[id]?.desktop?.anchor) || defaultAnchor)
  if (id && anchor) doc = patchSectionBase(doc, id, { anchor })

  // Place the practice offer just below the room comparison, also on a
  // membership page that has no comparison. The contact form uses the existing lead inbox.
  const plan = slug === 'memberships' && doc.content.find(b => b.type === 'RoleMembership')
  const after = plan && (doc.content.find(b => b.type === 'RoleStatement') ?? plan)
  const original = after && registry.components[after.type]
  if (after && after.props.id && original) {
    const Section = original.render
    const targetId = after.props.id
    config = { ...registry, components: { ...registry.components, [after.type]: {
      ...original,
      render: props => <><Section {...props} />{props.id === targetId && <ShearPractice />}</>,
    } } }
  }

  // Replace only the old two-price rental list. Never edit the source page.
  const rentals = slug === 'rooms' && id === 'hc-rooms-1' && bookingSection ? registry.components.RoleOfferings : null
  if (rentals) {
    const Original = rentals.render
    config = { ...registry, components: { ...registry.components, RoleOfferings: {
      ...rentals, render: props => props.id === id ? <>{bookingSection}</> : <Original {...props} />,
    } } }
  }
  // Keep the authored hero first. Service availability comes from the server, never the saved page.
  const sessions = slug === 'practitioners' && bookingSection && hero.props.id ? registry.components.RoleHero : null
  if (sessions) {
    const Hero = sessions.render
    config = { ...registry, components: { ...registry.components, RoleHero: {
      ...sessions, render: props => <><Hero {...props} />{props.id === hero.props.id && bookingSection}</>,
    } } }
  }
  const content = doc.content.map(block => {
    const p = block.props
    if (block === hero) {
      const props: typeof p = { ...p }
      if (p.variant === 'minimal' && p.image) {
        props.variant = slug === 'workshops' || slug === 'visit' ? 'full' : 'split'
        props.flip = slug === 'visit' || slug === 'gatherings' || slug === 'shop'
        if (['memberships', 'collective'].includes(slug) && !p.seal && !p.cardImage) {
          props.seal = 'SHEAR KARMA  ·  HEALING COLLECTIVE  ·  '
        }
      }
      if (anchor && !p.primaryHref && !p.primaryLabel) {
        props.primaryHref = '#' + anchor
        props.primaryLabel = action
      }
      if (sessions && (!p.primaryHref || p.primaryHref === '~/collective' || p.id === 'hc-practitioners-0')) {
        props.primaryHref = '#sessions'
        props.primaryLabel = 'Book a session'
      }
      if (rentals && p.id === 'hc-rooms-0') {
        props.primaryHref = '#reserve'
        props.primaryLabel = 'Find a room'
        props.lead = 'Choose a room and a time. We’ll hold it while the Collective reviews your request. Membership is optional.'
      }
      if (after && config !== registry && !p.secondaryHref && !p.secondaryLabel) {
        props.secondaryHref = '#practice'
        props.secondaryLabel = 'Set up your practice'
      }
      return { ...block, props }
    }
    if (rentals && p.id === 'hc-rooms-5') {
      return { ...block, props: { ...p, primaryHref:'#reserve', primaryLabel:'Find a time',
        lead:'Your time is held when you submit a request. Staff will confirm the room and setup with you.' } }
    }
    // The shop uses the same photograph for its intro and story.
    if (slug === 'shop' && block.type === 'RoleStory' && p.image && p.image === hero.props.image && hero.props.variant === 'minimal') {
      return { ...block, props: { ...p, variant: 'center', image: '' } }
    }
    return block
  })
  return { page: { ...page, doc: { ...doc, content } }, config, standalone: rentals || sessions ? null : bookingSection }
}
