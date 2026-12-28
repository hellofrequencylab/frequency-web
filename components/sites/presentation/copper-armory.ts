import type { PresentationDefaults } from './index'

// Conscious Copper Armory (private): the default variant per role, read from the design export's theme-kit/presentation.json.
// The owner's own pick on a block still wins.
export default {
  hero: 'split',
  statement: 'pull',
  story: 'split',
  steps: 'grid',
  offerings: 'cards',
  booking: 'board',
  gatherings: 'rows',
  firstvisit: 'thread',
  membership: 'tiers',
  shop: 'grid',
  library: 'grid',
  chapters: 'grid',
  proof: 'wall',
  stats: 'row',
  people: 'grid',
  gallery: 'mosaic',
  faq: 'stack',
  letter: 'inline',
  contact: 'split',
  locations: 'split',
  business: 'list',
  cta: 'center',
  recording: 'card',
} satisfies PresentationDefaults
