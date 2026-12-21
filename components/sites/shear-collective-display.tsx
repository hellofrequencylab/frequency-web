import type { ReactElement } from 'react'
import type { Config, Data } from '@/lib/page-editor/types'
import { cleanSectionAnchor, patchSectionBase } from '@/lib/sites/editor/state'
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

function insertAfter(registry: Config, block: Data['content'][number], extra: ReactElement): Config {
  const original = registry.components[block.type]
  const id = block.props.id
  if (!id || !original) return registry
  const Section = original.render
  return { ...registry, components: { ...registry.components, [block.type]: {
    ...original,
    render: props => <><Section {...props} />{props.id === id && extra}</>,
  } } }
}

export function collectiveDisplay<T extends { slug: string; doc: Data }>(page: T, registry: Config, homeAppointments?: ReactElement | null) {
  const { slug } = page
  let { doc } = page
  let config = registry
  const target = Object.hasOwn(destinations, slug) ? destinations[slug] : null
  const hero = doc.content.find(block => block.type === 'RoleHero')
  if (!hero) return { page, config }
  if (slug === 'home' && homeAppointments) {
    // Keep the opening photo and the three ways to visit together. If the
    // owner removes the cards, the scheduler still follows the hero.
    const cards = doc.content.find(block => block.type === 'RoleOfferings' && block.props.variant === 'cards')
    config = insertAfter(registry, cards ?? hero, homeAppointments)
    if (config === registry) return { page, config }
    // Both booking links retain their directory fallback when no roster is published.
    const content = doc.content.map(block => {
      const { props } = block
      if ((block !== hero && block.type !== 'RoleStory') ||
          props.primaryHref !== '~/practitioners' || props.primaryLabel !== 'Book a session') return block
      return { ...block, props: { ...props, primaryHref: '#appointments' } }
    })
    if (content.every((block, index) => block === doc.content[index])) return { page, config }
    return { page: { ...page, doc: { ...doc, content } }, config }
  }
  if (!target) return { page, config }
  const [kind, defaultAnchor, action] = target
  const section = doc.content.find(block => block.type === kind)
  const id = section?.props.id
  const anchor = id && (cleanSectionAnchor(doc.root.props?.websiteLayout?.[id]?.desktop?.anchor) || defaultAnchor)
  if (id && anchor) doc = patchSectionBase(doc, id, { anchor })

  // Place the practice offer just below the room comparison, also on a
  // membership page that has no comparison. The contact form uses the existing lead inbox.
  const plan = slug === 'memberships' && doc.content.find(b => b.type === 'RoleMembership')
  const after = plan && (doc.content.find(b => b.type === 'RoleStatement') ?? plan)
  if (after) config = insertAfter(registry, after, <ShearPractice />)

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
      if (config !== registry && !p.secondaryHref && !p.secondaryLabel) {
        props.secondaryHref = '#practice'
        props.secondaryLabel = 'Set up your practice'
      }
      return { ...block, props }
    }
    // The shop uses the same photograph for its intro and story.
    if (slug === 'shop' && block.type === 'RoleStory' && p.image && p.image === hero.props.image && hero.props.variant === 'minimal') {
      return { ...block, props: { ...p, variant: 'center', image: '' } }
    }
    return block
  })
  return { page: { ...page, doc: { ...doc, content } }, config }
}
