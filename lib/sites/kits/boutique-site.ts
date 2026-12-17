import { layoutDefault } from '@/lib/page-editor/layout'
import { BOUTIQUE_ACCENTS, BOUTIQUE_CARE_NOTE } from '@/lib/theme/boutique'
import type { KitPage, SiteKit } from './types'

// THE BOUTIQUE SITE (`boutique-site`): the ten calm pages of the Shear site (lib/sites/kits/shear-site.ts), made public with neutral
// sample content for any salon, spa or wellness boutique (owner 2026-12-16: "duplicate themes with the full kit, available in the theme
// store"): Home, Salon, Spa, Wellness, Team, Events, Memberships, Our Story, Journal and Visit. The studio is a sample ("Linden House");
// every name, price, address and line is a placeholder the owner replaces in the editor. Nothing here is any real studio's.
//
// Every page is built from the shared role blocks, so the owner edits every word and photo in the editor. The design's parts map to them
// (the skin, components/sites/boutique-css.ts, dresses each in the system's look):
//   · Hero: the full hero over the portrait; PageIntro: the minimal hero;
//   · StatementBand: the statement band (the forest band over the leaf texture), its facts as items;
//   · ServiceMenu: the ruled offerings list, prices in the clay numerals, each line a door to the site's own Book page;
//   · Notice: the story's ruled note (pricing notes, the care note beside energy work, the cancellation policy);
//   · FeatureList: the steps grid and the business list; PlanCard: membership tiers; ZigZag: the split story with the arched portrait;
//   · PractitionerCard: the people grid; EventCard: the events rows; Testimonial: proof as a quote; Gallery: the mosaic;
//   · VisitInfo: locations + contact.
//
// EVERY DOOR STAYS ON THE SITE: each link is a `~/` address the site mapper (siteLocalHref) resolves to the site's own page: `~/book` is
// the site's Book page once the Space takes bookings and its contact form until then; a plan or a package goes to the Memberships page;
// a journal entry goes to the Journal page; the letter takes the email right in its card.
//
// HOUSE VOICE (docs/marketing/voice-and-language-guide.md): no em dashes, no exclamation marks, no emoji. Sample prices are round and
// say "from" where a price varies. No medical claims: the care note sits beside energy work.

type Block = KitPage['blocks'][number]

const PHOTO = (name: string) => `/sites/boutique/photos/${name}.webp`
// The pictures are free-licence Unsplash photographs (unsplash.com/license; no attribution needed, credited here anyway), chosen
// with no faces and no brands, never Shear Karma's or any client's (owner 2026-12-17). The file names are the earlier drawn
// pictures', kept so every reference stays put: linen-arch-light = a stone bath in a quiet spa room (photo-1507652313519),
// sage-sprig = hands at work in a massage (photo-1519823551278), leaf-blades = fern leaves (photo-1497250681960),
// salon-hair = long hair from behind (photo-1522337360788), hot-stones = a hot stone massage (photo-1600334129128).
const HERO = PHOTO('linen-arch-light')
const PROFILE = PHOTO('sage-sprig')
const LEAF = PHOTO('leaf-blades')
const HAIR_PHOTO = PHOTO('salon-hair')
const STONES = PHOTO('hot-stones')
const role = (type: string, props: Record<string, unknown>): Block => ({ type, props: { variant: '', tone: '', ...props } })
/** A section that sits right under the one before it (a page intro). */
const flush = { ...layoutDefault, spaceTop: 'none' }
const none = { primaryLabel: '', primaryHref: '', secondaryLabel: '', secondaryHref: '' }
/** Booking, on the site: its Book page once the Space takes bookings, its contact form until then (siteLocalHref). */
const BOOK = '~/book'
/** The page that holds the plans, the packages and the gift cards. */
const SHOP = '~/memberships'
/** The contact form, on the Visit page. */
const ASK = '~/visit#ask'
/** The journal, on the site. */
const JOURNAL = '~/journal'

/** The sample studio's contact lines (placeholders: 555 numbers and an example.com address never reach anyone). */
const NAME = 'Linden House'
const ADDRESS = '128 Linden Lane, Suite 2'
const PHONE = '(555) 010-2040'
const EMAIL = 'hello@example.com'

/** The sample menu. [title, body, price, meta] */
type Line = [title: string, body: string, price: string, meta: string]
const HAIR: Line[] = [
  ['Haircut', 'Consultation, scalp massage, wash, cut and blow-dry.', '$85', '60 min'],
  ['Blowout', 'Wash, scalp massage and a smooth, lasting blow-dry.', '$55', '45 min'],
  ['Clipper cut', 'A clean, simple clipper cut.', '$40', '30 min'],
  ['Event styling', 'Hair for the day that matters.', 'from $75', '60 min'],
  ['Smoothing treatment', 'A gentle smoothing treatment for frizz and shine.', 'from $300', '120 min'],
]
const COLOUR: Line[] = [
  ['Root touch-up', 'Regrowth and gray coverage.', '$110', '90 min'],
  ['All-over color', 'One even color, root to tip.', '$160', '105 min'],
  ['Toner and gloss', 'Refresh tone and shine.', '$50', '30 min'],
  ['Face-framing highlights', 'Soft brightness around the face.', 'from $80', '75 min'],
  ['Balayage', 'Hand-painted, lived-in color.', 'from $180', '150 min'],
]
const TREATMENTS: Line[] = [
  ['Scalp spa', 'Steam, exfoliation and a long scalp massage.', 'from $110', '60 min'],
  ['Deep conditioning', 'A rich treatment, added to any service.', '$25', '15 min'],
]
const BODY: Line[] = [
  ['Massage · 60', 'Full body, unhurried, pressure to suit you.', '$120', '60 min'],
  ['Massage · 90', 'Full body, with time for the places that need it.', '$165', '90 min'],
  ['Signature facial', 'Cleanse, exfoliate, mask and massage.', '$130', '60 min'],
  ['Red light session', 'Fifteen quiet minutes under the panel.', '$25', '15 min'],
]
const WELLNESS: Line[] = [
  ['Reiki session', 'Breath, stillness and gentle hands-on energy work.', 'from $95', '45 min'],
  ['Breathwork one-to-one', 'A guided session to slow everything down.', '$90', '60 min'],
  ['Sound bath, private', 'Bowls and gongs, for you alone or with a friend.', '$120', '60 min'],
  ['Energy add-on', 'Add a short Reiki close to any salon or spa visit.', 'from $25', '15 min'],
]
/** A whole page's services as one Service menu: one section per group, the chips at the top jump to each, and every row carries its
 *  own Book button into the booking page. */
const serviceMenu = (eyebrow: string, title: string, lead: string, groups: [string, Line[]][], extra: Record<string, unknown> = {}) => role('RoleOfferings', {
  variant: 'menu', eyebrow, title, lead, actionLabel: '', actionHref: '', live: false,
  items: groups.flatMap(([group, lines]) => lines.map(([t, body, price, meta]) => ({ title: t, body, price, meta, href: BOOK, label: 'Book', group, image: '' }))), ...extra,
})
const note = (noteLabel: string, text: string, extra: Record<string, unknown> = {}) => role('RoleStory', {
  variant: 'center', eyebrow: '', title: '', lead: '', quote: '', image: '', alt: '', layout: flush,
  items: [], noteLabel, note: text, ...none, ...extra,
})

/** The sample plans. */
const PLANS = [
  { name: 'Color Care', price: '$95', per: '/ month', blurb: 'One root touch-up a month.', features: 'One root touch-up each month\n10% off every other service\n10% off retail', badge: 'Most loved', featured: true, label: 'Join', href: SHOP },
  { name: 'Scalp Spa', price: '$85', per: '/ month', blurb: 'A scalp spa with blowout each month.', features: 'One scalp spa with blowout\n10% off retail', badge: '', featured: false, label: 'Join', href: SHOP },
  { name: 'Massage', price: '$99', per: '/ month', blurb: 'One 60 minute massage a month.', features: 'One 60 minute massage\nMember price on longer sessions', badge: '', featured: false, label: 'Join', href: SHOP },
]
const PACKAGES = [
  { name: 'Reset program', price: '$900', per: 'program', blurb: 'Eight weeks of care, in person.', features: 'Four massages\nFour wellness sessions\nA plan to carry home', badge: '', featured: true, label: 'Ask about it', href: ASK },
  { name: 'Scalp Spa package', price: '$330', per: 'four visits', blurb: 'Buy three, the fourth is ours.', features: 'Four scalp spas', badge: '', featured: false, label: 'Ask to buy', href: ASK },
  { name: 'Massage package', price: '$360', per: 'four visits', blurb: 'Buy three 60 minute massages, the fourth is ours.', features: 'Four 60 minute massages', badge: '', featured: false, label: 'Ask to buy', href: ASK },
]

/** The sample people: names and lines the owner replaces with their own team. Photos are left for the owner to upload. */
const TEAM = [
  { name: 'Ava Reyes', role: 'Founder · color', bio: 'Twenty years behind the chair, and the reason the studio feels the way it does.', photo: '', href: '' },
  { name: 'Noor Haddad', role: 'Stylist', bio: 'Precision cuts, soft color and the scalp massage people come back for.', photo: '', href: '' },
  { name: 'Theo Marsh', role: 'Massage therapist', bio: 'Deep, quiet bodywork for busy shoulders.', photo: '', href: '' },
  { name: 'June Okafor', role: 'Esthetician', bio: 'Facials that leave skin calm and bright.', photo: '', href: '' },
  { name: 'Iris Lund', role: 'Reiki and breathwork', bio: 'One-to-one sessions and the monthly sound bath.', photo: '', href: '' },
]

const HOURS = 'Tue to Fri 10 to 7 · Sat 9 to 5 · Sun and Mon closed'
const POLICY = 'Please give 24 hours’ notice to change or cancel. Late cancellations and no-shows may be charged part of the service. Reminders come by text or email.'
const PRICING = 'Prices reflect time, product and technique. Please mention long or thick hair when you book, so we can hold the right amount of time.'

/** The closing call every page ends on: the forest band. */
const closing = (title = 'Slow down, *you are here.*', lead = 'Book a visit, or start with a conversation.') => role('RoleCta', {
  variant: 'band', tone: 'band', eyebrow: 'When you are ready', title, lead,
  primaryLabel: 'Book a visit', primaryHref: BOOK, secondaryLabel: 'Ask a question', secondaryHref: ASK,
})
const intro = (eyebrow: string, title: string, lead: string) => role('RoleHero', {
  variant: 'minimal', eyebrow, title, lead, image: '', alt: '', ...none,
})

/** THE BAND RHYTHM (the design's page): plain sections alternate linen and sunken sage, so a page reads as bands. A section set
 *  flush under the one before it (a page intro's content, a note) stays in that band; a forest band or a hero breaks the rhythm. */
function bands(blocks: Block[]): Block[] {
  let sunk = true
  return blocks.map((b, i) => {
    const props = b.props as Record<string, unknown>
    const layout = props.layout as { spaceTop?: string } | undefined
    if (props.tone === 'band' || (b.type === 'RoleHero' && props.variant === 'full')) { sunk = true; return b }
    const flushed = i > 0 && layout?.spaceTop === 'none'
    if (flushed === false) sunk = sunk === false
    if (props.tone) { sunk = props.tone === 'surface'; return b }
    return sunk ? { ...b, props: { ...props, tone: 'surface' } } : b
  })
}

function pages(): KitPage[] {
  // HOME
  const hero = role('RoleHero', {
    variant: 'full', eyebrow: 'Salon · Spa · Wellness', title: 'Slow down, *you are here.*',
    lead: 'A small salon, spa and wellness studio. Clean products, unhurried hands and a quiet room to land in.',
    image: HERO, alt: 'A stone bath and a palm in a quiet spa room', focus: '50% 45%',
    primaryLabel: 'Book a visit', primaryHref: BOOK, secondaryLabel: 'Our story', secondaryHref: '~/story',
  })
  const doors = role('RoleOfferings', {
    variant: 'cards', eyebrow: 'What we do', title: 'Care for the hair, *the body and the mind.*',
    lead: 'Salon work, massage and quiet wellness sessions, under one roof.', actionLabel: '', actionHref: '', live: false,
    items: [
      { title: 'The salon', body: 'Cuts and color with clean, gentle products.', price: '', href: '~/salon', image: HAIR_PHOTO, kicker: 'Hair and color' },
      { title: 'The spa', body: 'Massage, facials, scalp spa and red light.', price: '', href: '~/spa', image: STONES, kicker: 'Rest' },
      { title: 'Wellness', body: 'Reiki, breathwork and sound, one to one.', price: '', href: '~/wellness', image: PROFILE, kicker: 'Stillness' },
    ],
  })
  const promise = role('RoleStatement', {
    variant: 'band', tone: 'band', eyebrow: 'How we work', title: 'Gentle on you, *gentle on the planet.*',
    lead: 'Clean products, refillable bottles and as little waste as we can manage. Care that feels good all the way through.',
    primaryLabel: 'Our story', primaryHref: '~/story', secondaryLabel: '', secondaryHref: '',
    items: [{ text: 'Clean, low-tox products' }, { text: 'Refill, reuse, recycle' }, { text: 'Every visit starts with a conversation' }],
  })
  const next = role('RoleGatherings', {
    variant: 'rows', eyebrow: 'At the studio', title: 'Come to *the next one.*', lead: '', live: true, count: 3, image: '', alt: '',
    empty: 'New sound baths and workshops are on the way. Join the letter to hear first.', actionLabel: 'Every event', actionHref: '~/events', items: [],
  })
  const kind = role('RoleProof', {
    variant: 'quote', eyebrow: 'Kind words', title: '', lead: '',
    items: [{ quote: 'I came in for a haircut and left feeling like I had slept for a week. Everyone here takes their time.', name: 'Sample guest', role: 'Cut and scalp spa', photo: '', rating: 5 }],
    stats: [],
  })
  const plans = role('RoleMembership', { variant: 'tiers', eyebrow: 'Memberships', title: 'A little care, *every month.*', lead: 'Cancel with a month’s notice. Members save 10% on retail.', items: PLANS })
  const inside = role('RoleGallery', {
    variant: 'mosaic', eyebrow: 'Inside the studio', title: 'A look *inside.*', lead: '', actionLabel: 'Visit us', actionHref: '~/visit',
    items: [{ image: HERO, alt: 'A stone bath in a quiet spa room', caption: 'The quiet room' }, { image: LEAF, alt: 'Green fern leaves', caption: '' }, { image: PROFILE, alt: 'Hands at work during a massage', caption: '' }],
  })
  const letter = role('RoleLetter', {
    variant: 'card', eyebrow: 'Letters', title: 'A slower note, *once a month.*', lead: 'Seasonal rituals, studio events and the odd open appointment. Nothing more.',
    form: true, field: 'Email address', primaryLabel: 'Join the letter', primaryHref: '', note: 'One letter a month. Leave any time.',
  })

  // SALON
  const salonIntro = role('RoleHero', {
    variant: 'split', eyebrow: 'The salon', title: 'Gentle color, *beautiful hair.*',
    lead: 'Every visit begins with a consultation and ends with a few quiet minutes of care.',
    image: HAIR_PHOTO, alt: 'Long hair, seen from behind', focus: 'center 35%', primaryLabel: 'Book the salon', primaryHref: BOOK, secondaryLabel: '', secondaryHref: '',
  })
  const rituals = role('RoleSteps', {
    variant: 'grid', eyebrow: 'With every visit', title: 'Small *rituals.*', lead: 'Complimentary, chosen for you at the end of every service.',
    items: [
      { title: 'A warm towel', body: 'Lavender or eucalyptus, your choice.' },
      { title: 'A scalp massage', body: 'Five slow minutes before the wash.' },
      { title: 'Tea to finish', body: 'Something calming while your hair settles.' },
    ],
  })
  const products = role('RoleStory', {
    variant: 'split', eyebrow: 'What we use', title: 'Clean products, *and nothing harsh.*', lead: '',
    quote: '', image: LEAF, alt: 'Green fern leaves',
    items: [
      { text: 'We choose color and haircare made without the harshest chemicals, rich in plant oils and kind to the scalp.' },
      { text: 'Ask us about anything we put on your hair. We are always happy to show you the label.' },
    ],
    ...none,
  })
  const salonTeam = role('RolePeople', { variant: 'grid', eyebrow: 'The salon team', title: 'Who will *care for you.*', lead: '', items: TEAM.slice(0, 2) })

  // SPA
  const spaIntro = intro('The spa', 'Rest, *all the way down.*', 'Massage, facials, scalp spa and red light, in a quiet room at the back of the studio.')
  const massagePlan = role('RoleMembership', {
    variant: 'tiers', eyebrow: 'Keep it going', title: 'Massage, *every month.*', lead: '',
    items: [PLANS[2], { ...PACKAGES[2], label: 'See the packages', href: SHOP }],
  })

  // WELLNESS
  const sanctuary = role('RoleStory', {
    variant: 'split', eyebrow: 'The quiet room', title: 'A room for *the inner work.*', lead: '', quote: '', image: PROFILE, alt: 'Hands at work during a massage',
    items: [
      { text: 'Behind the salon is a quiet room for breathwork, sound and one-to-one sessions. Come for a single session, or add a short close to any salon or spa visit.' },
      { text: 'Every session starts with a few minutes to talk about what you need today.' },
    ],
    ...none,
  })
  const program = role('RoleMembership', { variant: 'spotlight', eyebrow: 'The program', title: 'The *Reset.*', lead: 'Eight weeks of care, in person.', items: [PACKAGES[0]] })
  const sits = role('RoleGatherings', {
    variant: 'rows', eyebrow: 'Weekly sit', title: 'Sit *with us.*', lead: 'A short guided meditation most weeks, open to everyone.',
    live: true, count: 4, image: '', alt: '', empty: 'The next dates are being set. Join the letter to hear first.', actionLabel: '', actionHref: '', items: [],
  })

  // TEAM
  const teamIntro = intro('The team', 'The people who *care for you.*', 'Stylists, therapists and practitioners, each with their own craft, under one roof.')
  const team = role('RolePeople', { variant: 'grid', eyebrow: '', title: '', lead: '', layout: flush, items: TEAM })
  const practise = role('RoleStatement', {
    variant: 'band', tone: 'band', eyebrow: 'Work with us', title: 'Bring your practice *here.*',
    lead: 'We rent the quiet room and the event space to independent practitioners by the hour. Ask and we will send the details.',
    primaryLabel: 'Ask about a room', primaryHref: ASK, secondaryLabel: '', secondaryHref: '', items: [],
  })

  // EVENTS
  const eventsIntro = intro('Events', 'Sound, circles *and workshops.*', 'Sound baths, meditation, workshops and small classes, at the studio.')
  const calendar = role('RoleGatherings', {
    variant: 'rows', eyebrow: '', title: '', lead: '', live: true, count: 12, image: '', alt: '', layout: flush,
    empty: 'New dates are on the way. Join the letter to hear first.', actionLabel: '', actionHref: '', items: [],
  })
  // Events the studio holds through the year without a fixed calendar: each row asks for the next date, so the page is never empty
  // while the calendar above fills from the Space's own events.
  const yearRound = role('RoleOfferings', {
    variant: 'menu', eyebrow: 'Through the year', title: 'Ask for *the next date.*', lead: 'These come round again and again. Ask and we will tell you when the next one is.',
    actionLabel: '', actionHref: '', live: false,
    items: ([
      ['Sound and stillness', 'New moon sound bath', 'Sound and stillness on the new moon.', 'Monthly'],
      ['Sound and stillness', 'Weekly sit', 'A short guided meditation, open to all.', 'Weekly'],
      ['Workshops', 'Hair care at home', 'How to keep color and curls happy between visits.', 'Seasonal'],
      ['Workshops', 'Self-massage basics', 'Simple ways to ease the neck and shoulders.', ''],
    ] as const).map(([group, title, body, meta]) => ({ title, body, price: '', meta, href: ASK, label: 'Ask for the next date', group, image: '' })),
  })
  const rental = role('RoleBusiness', {
    variant: 'list', eyebrow: 'Rent the space', title: 'Hold your event *here.*', lead: 'By the hour. Ask for a date and we will write back within a day.',
    items: [
      { name: 'The room', body: 'Soft lighting, heat and air, water and tea.' },
      { name: 'Seats and mats', body: 'Chairs, mats and blankets for a small group.' },
      { name: 'Sound and screen', body: 'A speaker, WiFi and a screen.' },
    ],
  })

  // MEMBERSHIPS AND GIFTS
  const memIntro = intro('Memberships and gifts', 'A little care, *every month.*', 'Three memberships, a few packages and gift cards for someone you love.')
  // On this page a Join opens the form (the page is already the plans); the Space's own tiers, once set, take the cards and their
  // buttons join on the site.
  const memberships = role('RoleMembership', { variant: 'tiers', eyebrow: 'Memberships', title: '', lead: '', layout: flush, items: PLANS.map((p) => ({ ...p, href: ASK })) })
  // The packages and gift cards are the Space's own products: each card opens its product page on the site, where it is bought with
  // an email. The typed rows below stand in only until the Space's products are connected.
  const packages = role('RoleBooking', {
    variant: 'cards', eyebrow: 'Packages', title: 'Buy a few, *the next is ours.*', lead: '', actionLabel: '', actionHref: '', packages: true,
    items: PACKAGES.map((k) => ({ title: k.name, day: '', body: k.blurb, includes: k.features, price: k.price, priceLabel: 'Package', badge: k.badge, label: k.label, href: k.href })),
  })
  const gifts = role('RoleShop', {
    live: true, variant: 'grid', eyebrow: 'Gift cards', title: 'Give *a visit.*', lead: 'Sent by email on the day you choose, with your message.', actionLabel: '', actionHref: '',
    items: ['$50', '$100', '$150'].map((v) => ({ name: v, price: 'Gift card', image: '', badge: '', href: ASK })).concat([{ name: 'Any amount', price: 'Gift card', image: '', badge: '', href: ASK }]),
  })

  // OUR STORY
  const storyIntro = role('RoleStory', {
    variant: 'split', eyebrow: 'Our story', title: 'A small place, *made with care.*', lead: '', quote: '', image: PROFILE, alt: 'Hands at work during a massage',
    items: [
      { text: `${NAME} began with a simple idea: beauty and rest should never cost your health, or the planet’s.` },
      { text: 'Every visit begins with a conversation and ends with a few quiet minutes. Nothing is rushed here.' },
    ],
    ...none,
  })
  const belief = role('RoleStory', {
    variant: 'center', eyebrow: 'What we believe', title: 'Care *comes back.*', lead: '', quote: 'Slow beauty, done kindly.', image: '', alt: '',
    items: [{ text: 'We try to leave every guest, every practitioner and every bit of the planet a little better than we found them.' }],
    ...none,
  })
  const proofs = role('RoleStats', {
    variant: 'band', tone: 'band', eyebrow: 'By the numbers', title: 'Kept *honestly.*', lead: '',
    items: [
      { value: '10', label: 'Years in the neighborhood', note: '' },
      { value: '5', label: 'People who will care for you', note: '' },
      { value: '3', label: 'Ways in: salon, spa and wellness', note: '' },
      { value: '1', label: 'Quiet room for the inner work', note: '' },
    ],
  })
  const ENTRIES = [
    { title: 'Five ways to make color last', kind: 'Journal', meta: 'Spring', image: PROFILE },
    { title: 'Why we slowed everything down', kind: 'Journal', meta: 'Winter', image: LEAF },
  ]
  const journal = role('RoleLibrary', {
    variant: 'grid', eyebrow: 'Journal', title: 'Notes on *slow beauty.*', lead: '', actionLabel: 'Read the journal', actionHref: JOURNAL,
    items: ENTRIES.map((e) => ({ ...e, href: JOURNAL })),
  })
  const journalIntro = intro('Journal', 'Notes on *slow beauty.*', 'Stories and news from the studio, written here and kept here.')
  const entries = role('RoleLibrary', {
    variant: 'grid', eyebrow: '', title: '', lead: '', actionLabel: '', actionHref: '', layout: flush,
    items: ENTRIES.map((e) => ({ ...e, href: '' })),
  })

  // VISIT
  const visitIntro = intro('Visit', 'Find *the door.*', 'Suite 2, with easy parking outside.')
  const findUs = role('RoleLocations', {
    variant: 'card', eyebrow: '', title: '', lead: '', layout: flush,
    address: ADDRESS, areas: 'Your neighborhood and the towns around it',
    primaryLabel: 'Get directions', primaryHref: '',
    items: [{ label: 'Hours', value: HOURS }, { label: 'Phone', value: PHONE }, { label: 'Email', value: EMAIL }],
  })
  const policy = note('Good to know', POLICY)
  const firstVisit = role('RoleFirstVisit', {
    variant: 'grid', eyebrow: 'Your first visit', title: 'What *to expect.*', lead: 'Nothing is a surprise here.',
    items: [
      { title: 'Before', body: 'No prep needed. Arrive ten minutes early to settle in with tea.' },
      { title: 'At the door', body: 'Someone from the team says hello and walks you through the space.' },
      { title: 'During', body: 'Every first service begins with a conversation about what you want to feel.' },
      { title: 'After', body: 'A few quiet minutes to close, and notes on care to take home.' },
    ],
  })
  const ask = role('RoleContact', {
    variant: 'split', eyebrow: 'Ask a question', title: 'Write *to us.*', lead: 'Ask about a booking, a membership, a gift card or the space. A person will answer.',
    items: [{ label: 'Phone', value: PHONE, href: 'tel:+15550102040' }, { label: 'Email', value: EMAIL, href: `mailto:${EMAIL}` }],
    form: true, topics: 'A booking\nA membership, package or gift card\nSpace rental\nSomething else', primaryLabel: 'Send', primaryHref: '', secondaryLabel: '', secondaryHref: '', note: '',
  })
  const faq = role('RoleFaq', {
    variant: 'split', eyebrow: 'Questions', title: 'Before you *come in.*', lead: 'Anything else, write to us and a person will answer.', live: false,
    items: [
      { question: 'What products do you use?', answer: 'Clean, low-tox color and haircare. Ask at any visit and we will show you the label.' },
      { question: 'What is your cancellation policy?', answer: POLICY },
      { question: 'Is there parking?', answer: 'Yes, right outside the studio.' },
      { question: 'Can I buy a gift card?', answer: 'Yes: $50, $100, $150 or your own amount, sent by email on the day you choose.' },
    ],
  })

  const seo = (title: string, description: string) => ({ title, description })
  return [
    { slug: 'home', label: 'Home', seo: seo(`${NAME} · Salon, spa and wellness`, 'A small salon, spa and wellness studio. Clean products, unhurried hands and a quiet room to land in.'), blocks: bands([hero, doors, promise, next, kind, plans, inside, letter, closing()]) },
    { slug: 'salon', label: 'Salon', seo: seo('The salon', 'Cuts and color with clean, gentle products. Every visit begins with a consultation.'), blocks: bands([salonIntro, serviceMenu('The menu', 'Cuts, color and *care.*', 'Every service begins with a consultation.', [['Cuts and styling', HAIR], ['Color', COLOUR], ['Scalp and hair care', TREATMENTS]]), note('Pricing notes', PRICING), rituals, products, salonTeam, closing()]) },
    { slug: 'spa', label: 'Spa', seo: seo('The spa', 'Massage, facials, scalp spa and red light in a quiet room.'), blocks: bands([spaIntro, serviceMenu('', '', '', [['Massage and body', BODY], ['Scalp spa', TREATMENTS.slice(0, 1)]], { layout: flush }), massagePlan, closing()]) },
    { slug: 'wellness', label: 'Wellness', seo: seo('Wellness', 'Reiki, breathwork and private sound baths, one to one.'), blocks: bands([sanctuary, serviceMenu('Sessions', 'Wellness *sessions.*', '', [['', WELLNESS]]), note('About energy work', BOUTIQUE_CARE_NOTE), program, sits, closing()]) },
    { slug: 'team', label: 'Team', seo: seo('The team', 'The stylists, therapists and practitioners who will care for you.'), blocks: bands([teamIntro, team, practise, closing('Meet us *in person.*', 'Book with anyone on the team, or ask who is right for you.')]) },
    { slug: 'events', label: 'Events', seo: seo('Events', 'Sound baths, meditation and small workshops at the studio, and the space to rent.'), blocks: bands([eventsIntro, calendar, yearRound, rental, closing('Hold your event *here.*', 'Ask for a date and we will write back within a day.')]) },
    { slug: 'memberships', label: 'Memberships', seo: seo('Memberships and gifts', 'Memberships, packages and gift cards for the salon, the spa and wellness.'), blocks: bands([memIntro, memberships, packages, gifts, closing()]) },
    { slug: 'story', label: 'Our story', seo: seo('Our story', `${NAME}: a small salon, spa and wellness studio, made with care.`), blocks: bands([storyIntro, belief, proofs, journal, closing()]) },
    { slug: 'journal', label: 'Journal', seo: seo('Journal', 'Notes on slow beauty: stories and news from the studio.'), blocks: bands([journalIntro, entries, letter, closing()]) },
    { slug: 'visit', label: 'Visit', seo: seo('Visit', 'Hours, parking, the cancellation policy and how to reach us.'), blocks: bands([visitIntro, findUs, policy, firstVisit, ask, faq]) },
  ]
}

export function boutiqueSiteKit(): SiteKit {
  return {
    id: 'boutique-site', version: 1, theme: 'Boutique', niche: 'general', label: 'Boutique · the full site',
    description: 'Ten calm pages for a salon, spa or wellness boutique: Home, Salon, Spa, Wellness, Team, Events, Memberships, Our Story, Journal and Visit.',
    accent: BOUTIQUE_ACCENTS.sage.day.accent,
    chrome: { tagline: 'Salon · Spa · Wellness', cta: { label: 'Book', href: '/book' } },
    pages: pages(),
  }
}
