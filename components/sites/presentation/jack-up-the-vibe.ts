import type { PresentationDefaults } from './index'

// Default role layouts for Jack Up the Vibe (LIVE-3163), from the handoff's kit/presentation.json: each of the 22 role blocks in the
// version the design draws first, dressed by the skin (components/sites/jack-up-the-vibe-css.ts). The skin adds the numbered rail
// beside the copy, the ripples on the hero and the band, and the ruled rows on steps and the first-visit thread. A layout the owner
// picked wins.
export default {
  hero: 'split',
  statement: 'band',
  story: 'split',
  steps: 'strip',
  offerings: 'cards',
  booking: 'board',
  gatherings: 'rows',
  firstvisit: 'thread',
  membership: 'tiers',
  shop: 'grid',
  library: 'list',
  chapters: 'grid',
  proof: 'wall',
  stats: 'row',
  people: 'founder',
  gallery: 'mosaic',
  faq: 'split',
  letter: 'card',
  contact: 'split',
  locations: 'split',
  business: 'list',
  cta: 'split',
  recording: 'split',
} satisfies PresentationDefaults
