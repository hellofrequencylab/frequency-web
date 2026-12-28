import type { PresentationDefaults } from './index'

// Default role layouts for Boutique, the same as Shear's (components/sites/presentation/shear.ts, its design system's Rebuild on Frequency map): each
// of the 22 role blocks in the version the design draws first, dressed by the skin (components/sites/boutique-css.ts): the arch on
// portraits and story photographs, the forest band over the leaf texture, the clay ember on prices and dates. A layout the owner
// picked wins.
export default {
  hero: 'full',
  statement: 'band',
  story: 'split',
  steps: 'grid',
  offerings: 'list',
  booking: 'cards',
  gatherings: 'rows',
  firstvisit: 'grid',
  membership: 'tiers',
  shop: 'grid',
  library: 'grid',
  chapters: 'grid',
  proof: 'quote',
  stats: 'band',
  people: 'grid',
  gallery: 'mosaic',
  faq: 'split',
  letter: 'card',
  contact: 'split',
  locations: 'card',
  business: 'list',
  cta: 'band',
  recording: 'band',
} satisfies PresentationDefaults
