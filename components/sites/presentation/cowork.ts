import type { PresentationDefaults } from './index'

// Co-Work (public duplicate of Meld): the same default variant per role as Meld, read from the Meld export's own
// theme.manifest.json (roles.*.default, docs/design-systems/meld). The owner's own pick on a block still wins.
export default {
  hero: 'split',
  statement: 'band',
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
  gallery: 'grid',
  faq: 'split',
  letter: 'card',
  contact: 'split',
  locations: 'split',
  business: 'list',
  cta: 'band',
  recording: 'band',
} satisfies PresentationDefaults
