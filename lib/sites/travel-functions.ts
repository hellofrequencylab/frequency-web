// THE TRAVEL FUNCTIONS (LIVE-3231): each Frequency function the Travel theme draws as one synced block set, the design export's
// frequency/travel-functions.json row for row (written by script, never retyped), mirroring lib/sites/new-world-functions.ts. One
// row names all four surfaces a function shows up on: the website block(s), the Spotlight door, the Space tab and the email it
// sends. A site entry may carry a layout ("TravelRooms:deposit"): that function owns the block only in that layout.
// PURE: no React, no Next, no Supabase.

/** The rows or the switch a function needs before it is offered. */
type TravelNeed = 'team' | 'posts' | 'booking' | 'depositTier' | 'eventQuestions' | 'groups' | 'programs' | 'checkin' | 'giftCards' | 'plans' | 'products'
type Email = 'event' | 'receipt' | 'review' | 'inquiry' | 'post' | 'letter' | 'confirm' | 'welcome' | 'reminder' | 'order' | 'member'
type Icon = 'event' | 'page' | 'ticket' | 'user' | 'door' | 'message' | 'pin' | 'send' | 'photo' | 'help' | 'clock' | 'shield' | 'circle' | 'practice' | 'qr' | 'membership' | 'tag'

interface TravelFunction {
  id: string
  label: string
  /** The Frequency feature the function is built on. */
  builtOn: string
  /** always: on for every Travel site. switched: on only when the Space turned the feature on. Either way `needs` must have rows. */
  on: 'always' | 'switched'
  needs: TravelNeed | null
  /** The website blocks that draw this function, each optionally "Type:layout". */
  site: readonly string[]
  /** The Spotlight door's title and the line under it, or null when the function has no door. */
  door: string | null
  why: string | null
  /** The Space page tab it lives on. */
  space: string
  /** The email it sends, or null when it lives on the site and the Space only. */
  email: Email | null
  icon: Icon
  /** Where the door goes, relative to the site. */
  href: string
}

export const TRAVEL_FUNCTIONS: readonly TravelFunction[] = [
  { id: 'trips', label: 'Trips', builtOn: 'Events with ticket tiers', on: 'always', needs: null, site: ['TravelTrips', 'TravelTripFeature', 'TravelPastTrips'], door: 'Upcoming trips', why: 'Dates, beds left and prices', space: "What's happening", email: 'event', icon: 'event', href: '/trips' },
  { id: 'itinerary', label: 'Itinerary', builtOn: 'Event description sections', on: 'always', needs: null, site: ['TravelItinerary'], door: null, why: null, space: "What's happening (inside the event)", email: null, icon: 'page', href: '/trip' },
  { id: 'rooms', label: 'Rooms and prices', builtOn: 'Ticket tiers, capacity, waitlist, sales window', on: 'always', needs: null, site: ['TravelRooms', 'TravelIncluded'], door: null, why: null, space: "What's happening (inside the event)", email: 'receipt', icon: 'ticket', href: '/trip#rooms' },
  { id: 'hosts', label: 'Hosts and local guides', builtOn: 'Team, plus co-host Collaborator Spaces', on: 'always', needs: 'team', site: ['TravelHosts', 'TravelPartners'], door: 'Meet your hosts', why: 'Faces and first names', space: 'About', email: null, icon: 'user', href: '/about' },
  { id: 'firstday', label: 'What it is like', builtOn: 'First visit content', on: 'always', needs: null, site: ['TravelFirstDay'], door: 'What to expect', why: 'Who, how long, what to bring', space: 'About', email: null, icon: 'door', href: '/about' },
  { id: 'reviews', label: 'Reviews', builtOn: 'Reviews', on: 'always', needs: null, site: ['TravelPostcards'], door: 'Read traveler notes', why: 'Postcards from past trips', space: 'Reviews', email: 'review', icon: 'message', href: '/reviews' },
  { id: 'places', label: 'Where we go', builtOn: 'Locations', on: 'always', needs: null, site: ['TravelPlaces', 'TravelGettingThere'], door: 'Where we go', why: 'A few places we know well', space: 'About', email: null, icon: 'pin', href: '/trips' },
  { id: 'ask', label: 'Ask a question', builtOn: 'Forms and contact', on: 'always', needs: null, site: ['TravelAsk'], door: 'Ask a question', why: 'A person writes back', space: 'About', email: 'inquiry', icon: 'message', href: '/contact' },
  { id: 'journal', label: 'Field notes', builtOn: 'Posts and library', on: 'always', needs: 'posts', site: ['TravelJournal'], door: 'Field notes', why: 'Stories and packing lists', space: 'Posts', email: 'post', icon: 'page', href: '/field-notes' },
  { id: 'letter', label: 'The letter', builtOn: 'Newsletter', on: 'always', needs: null, site: ['TravelLetter'], door: 'Get the letter', why: 'New dates first, once a month', space: 'About', email: 'letter', icon: 'send', href: '/#letter' },
  { id: 'gallery', label: 'Gallery', builtOn: 'Gallery', on: 'always', needs: null, site: ['TravelGallery'], door: 'See past trips', why: 'How it actually looked', space: 'About', email: null, icon: 'photo', href: '/gallery' },
  { id: 'faq', label: 'FAQ', builtOn: 'FAQ', on: 'always', needs: null, site: ['TravelFaq'], door: null, why: null, space: 'About', email: null, icon: 'help', href: '/trip' },
  { id: 'call', label: 'Talk first', builtOn: 'Booking services (picker, Zoom)', on: 'switched', needs: 'booking', site: ['TravelCall'], door: 'Book a call', why: '15 minutes with a host', space: 'Book', email: 'confirm', icon: 'clock', href: '/book-a-call' },
  { id: 'deposit', label: 'Deposit and balance', builtOn: 'A deposit ticket tier plus a balance tier', on: 'switched', needs: 'depositTier', site: ['TravelRooms:deposit'], door: null, why: null, space: "What's happening (inside the event)", email: 'receipt', icon: 'ticket', href: '/trip#rooms' },
  { id: 'travelerform', label: 'Traveler form', builtOn: 'Event questions', on: 'switched', needs: 'eventQuestions', site: ['TravelBeforeYouGo'], door: null, why: null, space: "What's happening (inside the event)", email: 'confirm', icon: 'shield', href: '/trip' },
  { id: 'group', label: 'The group before you go', builtOn: 'Circles', on: 'switched', needs: 'groups', site: ['TravelGroup'], door: 'Meet the group', why: 'Wave hello before you pack', space: 'Groups', email: 'welcome', icon: 'circle', href: '/groups' },
  { id: 'prep', label: 'Prep and after-trip program', builtOn: 'Journeys and Practices', on: 'switched', needs: 'programs', site: ['TravelPrep'], door: 'Get ready', why: 'Five minutes a day', space: 'Programs', email: 'welcome', icon: 'practice', href: '/programs' },
  { id: 'arrival', label: 'Arrival', builtOn: 'QR check-in and Codes', on: 'switched', needs: 'checkin', site: ['TravelArrival'], door: null, why: null, space: "What's happening (inside the event)", email: 'reminder', icon: 'qr', href: '/trip' },
  { id: 'gift', label: 'Gift a trip', builtOn: 'Gift cards in the Shop', on: 'switched', needs: 'giftCards', site: ['TravelGift'], door: 'Gift a trip', why: 'Give someone a week to breathe', space: 'Shop', email: 'order', icon: 'ticket', href: '/gift' },
  { id: 'alumni', label: 'Alumni', builtOn: 'Memberships', on: 'switched', needs: 'plans', site: ['TravelAlumni'], door: 'Alumni', why: 'Early access and the alumni group', space: 'Membership', email: 'member', icon: 'membership', href: '/alumni' },
  { id: 'shop', label: 'Shop', builtOn: 'Products', on: 'switched', needs: 'products', site: ['TravelShop'], door: 'Shop', why: 'Guides, kits and prints', space: 'Shop', email: 'order', icon: 'tag', href: '/shop' },
]

/** The order the Spotlight shows its doors in, by function id. */
export const TRAVEL_SPOTLIGHT_DOOR_ORDER: readonly string[] = ['trips', 'call', 'group', 'gift', 'journal', 'letter', 'reviews']
/** The Space page tabs a Travel Space shows, in order. */
export const TRAVEL_SPACE_TABS: readonly string[] = ["What's happening", 'Book', 'Groups', 'Programs', 'Shop', 'Membership', 'Reviews', 'Posts', 'About']

/** The functions a Space turns on: every always-on function and each switched one the Space switched on, less any whose
 *  needed rows the Space does not carry. A switched function is on only with BOTH the switch and the rows. */
export function travelFunctionsFor(switchedOn: (id: string) => boolean, has: (need: TravelNeed) => boolean): TravelFunction[] {
  return TRAVEL_FUNCTIONS.filter((f) => (f.on === 'always' || switchedOn(f.id)) && (f.needs === null || has(f.needs)))
}

/** Which function a website block draws, or undefined for a block every site keeps (the chrome, the hero, the story and the
 *  rest). A function that names a layout ("TravelRooms:deposit") owns the block in that layout; any other layout goes to the
 *  function that names the bare block. */
export function travelSectionFunction(type: string, variant?: string): string | undefined {
  const exact = variant ? TRAVEL_FUNCTIONS.find((f) => f.site.includes(`${type}:${variant}`)) : undefined
  return (exact ?? TRAVEL_FUNCTIONS.find((f) => f.site.includes(type)))?.id
}
