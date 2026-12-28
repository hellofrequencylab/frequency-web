import type { PresentationDefaults } from './index'

// Hearts on Fire (private): the default variant per role, read from the export's own kit presentation.json
// (design_handoff_frequency_theme/kit/presentation.json, `defaults`). Business `one` has no repo variant, so it takes `list`;
// the export's proposed roles (give, player) are not repo roles yet. The owner's own pick on a block still wins.
export default {
  hero: 'full',
  statement: 'band',
  story: 'split',
  steps: 'strip',
  offerings: 'list',
  booking: 'board',
  gatherings: 'split',
  firstvisit: 'thread',
  membership: 'tiers',
  shop: 'grid',
  library: 'featured',
  chapters: 'grid',
  proof: 'wall',
  stats: 'row',
  people: 'founder',
  gallery: 'mosaic',
  faq: 'split',
  letter: 'band',
  contact: 'split',
  locations: 'split',
  business: 'list',
  cta: 'center',
  recording: 'card',
} satisfies PresentationDefaults
