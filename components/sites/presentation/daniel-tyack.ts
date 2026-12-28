import type { PresentationDefaults } from './index'

// Initial native block arrangements follow the supplied site kit's poster-first layout; explicit owner choices still win.
export default {
  hero: 'split',
  statement: 'pull',
  steps: 'grid',
  stats: 'row',
  offerings: 'cards',
  gatherings: 'rows',
  people: 'founder',
  proof: 'wall',
  gallery: 'carousel',
  library: 'grid',
  shop: 'grid',
  faq: 'split',
  letter: 'band',
  contact: 'split',
  cta: 'band',
  recording: 'band',
  chapters: 'grid',
} satisfies PresentationDefaults
