import type { PresentationDefaults } from './index'

// The Celestial Table (private): the default variant per role, read from the export's own theme.manifest.json
// (roles.*.default, docs/design-systems/celestial-table/theme.manifest.json). The owner's own pick on a block still wins.
export default {
  hero: 'center',
  statement: 'pull',
  story: 'center',
  steps: 'timeline',
  offerings: 'cards',
  booking: 'cards',
  gatherings: 'agenda',
  firstvisit: 'thread',
  membership: 'spotlight',
  shop: 'list',
  library: 'list',
  chapters: 'list',
  proof: 'quote',
  stats: 'row',
  people: 'founder',
  gallery: 'carousel',
  faq: 'stack',
  letter: 'inline',
  contact: 'center',
  locations: 'card',
  business: 'list',
  cta: 'band',
  recording: 'band',
} satisfies PresentationDefaults
