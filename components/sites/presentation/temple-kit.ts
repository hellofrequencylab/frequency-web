import type { PresentationDefaults } from './index'

// Default role layouts for this theme (LIVE-1861). A block with no layout picked draws these; a layout the owner picked always wins.
export default {
  hero: 'split',
  proof: 'quote',
  gatherings: 'cards',
  offerings: 'cards',
  steps: 'timeline',
  statement: 'pull',
  faq: 'stack',
  letter: 'card',
  firstvisit: 'thread',
  booking: 'cards',
  locations: 'card',
  business: 'list',
  story: 'center',
  membership: 'tiers',
  cta: 'center',
  recording: 'card',
  give: 'card',
  contact: 'center',
  stats: 'row',
  shop: 'grid',
  library: 'featured',
  people: 'founder',
  gallery: 'carousel',
  chapters: 'list',
} satisfies PresentationDefaults
