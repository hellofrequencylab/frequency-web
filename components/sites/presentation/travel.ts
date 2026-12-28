import type { PresentationDefaults } from './index'

// Travel: the default variant per role, read from the design export's frequency/travel-presentation.json (each Travel block's
// role and its `default`), mapped onto the nearest variant every role block already draws. The owner's own pick still wins.
export default {
  hero: 'full', // TravelHero full
  statement: 'band', // TravelStatement photo band
  story: 'split', // TravelStory long
  steps: 'timeline', // TravelSteps route
  offerings: 'cards', // TravelTrips cards
  booking: 'cards', // TravelCall card
  gatherings: 'cards', // TravelTrips rail
  firstvisit: 'thread', // TravelFirstDay card
  membership: 'tiers', // TravelAlumni tiers
  shop: 'grid', // TravelShop grid
  library: 'list', // TravelJournal list
  chapters: 'list', // TravelPlaces chapters
  proof: 'wall', // TravelPostcards wall
  stats: 'row', // TravelPostcards figures
  people: 'grid', // TravelHosts grid
  gallery: 'mosaic', // TravelGallery mosaic
  faq: 'split', // TravelFaq two-column
  letter: 'band', // TravelLetter band
  contact: 'split', // TravelAsk form
  locations: 'list', // TravelPlaces list
  business: 'list', // TravelBusiness strip
  cta: 'band', // TravelClose band
  recording: 'band',
} satisfies PresentationDefaults
