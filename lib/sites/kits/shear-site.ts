import { layoutDefault } from '@/lib/page-editor/layout'
import { SHEAR_ACCENTS, SHEAR_CARE_NOTE } from '@/lib/theme/shear'
import type { KitPage, SiteKit } from './types'

// THE SHEAR KARMA SITE (`shear-site`): the calm pages of the "Shear Karma" design system's Rebuild on Frequency map
// (frequency-blocks.md §3: Home, Salon, Spa and Body, Healing, The Collective, Gatherings, Memberships and Gifts, Our Story, Visit),
// and the Journal (LIVE-3884),
// filled from its site audit of shearkarma.com (14 Dec 2026): the GlossGenius menu with today's prices, the memberships and packages,
// the practitioners, the hours, the address with Suite B, the cancellation policy, the certifications. PRIVATE like its theme: no index
// lists it, so only the Space `shearkarma` is ever given it, by id.
//
// Every page is built from the shared role blocks, so the owner edits every word and photo in the editor. The design's parts map to them
// (the skin, components/sites/shear-css.ts, dresses each in the system's look):
//   · Hero: the full hero over the portrait; PageIntro: the minimal hero;
//   · StatementBand: the statement band (the forest band over the leaf texture), its facts as items;
//   · ServiceMenu: the ruled offerings list, prices in the clay numerals, each line a door to the site's own Book page;
//   · Notice: the story's ruled note (pricing notes, the care note beside healing, the cancellation policy);
//   · FeatureList: the steps grid (Karmic Rituals) and the business list (what the space includes);
//   · PlanCard: membership tiers; ZigZag: the split story with the arched portrait; PractitionerCard: the people grid;
//   · EventCard: the gatherings rows; Testimonial: proof as a quote; Gallery: the mosaic; VisitInfo: locations + contact.
//
// EVERY DOOR STAYS ON THE SITE (LIVE-3884, owner 2026-12-15): no link here leaves for GlossGenius, the old shearkarma.com/post
// pages or Frequency. Each is a `~/` address the site mapper (siteLocalHref) resolves to the site's own page: `~/book` is the
// site's Book page once the Space takes bookings and its contact form until then; a plan or a package goes to the Memberships
// page, which holds the plans, the packages and the gift cards; a journal entry goes to the Journal page; the letter takes the
// email right in its card. Only the map link (directions), phone and email lines point anywhere else.
//
// HOUSE VOICE (docs/marketing/voice-and-language-guide.md): no em dashes, no exclamation marks, no emoji. Prices are GlossGenius's, the
// source of truth for booking (site audit §3); a price that varies says "from". No medical claims: the care note sits beside healing.

type Block = KitPage['blocks'][number]

const PHOTO = (name: string) => `/sites/shear/photos/${name}.webp`
const HERO = PHOTO('hero-knit-portrait')
const PROFILE = PHOTO('golden-hour-profile')
const LEAF = PHOTO('leaf-blades')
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

/** The menu (site audit §3, GlossGenius). [title, body, price, meta] */
type Line = [title: string, body: string, price: string, meta: string]
const HAIR: Line[] = [
  ['Haircut', 'Consultation, scalp and neck massage, signature shampoo, trim and blow-dry.', '$90', '60 min'],
  ['Blowout', 'Wash, scalp massage and a smooth, lasting blow-dry.', '$57', '45 min'],
  ['Barber haircut', 'A clean clipper cut.', '$42', '30 min'],
  ['Event styling', 'Hair for the day that matters.', 'from $77', '60 min'],
  ['Keratin treatment', 'Cezanne, hypoallergenic and formaldehyde-free. New clients leave a $20 deposit.', 'from $325', '135 min'],
  ['Curl Cult perm', 'Vegan, built on pea protein.', '$197', '120 min'],
  ['Extensions', 'Tape-in installation and lifts, after a consultation.', 'Ask', '60 min'],
]
const COLOUR: Line[] = [
  ['Rooting Your Inner Self', 'Regrowth and gray coverage with Innersense Color Purity. Extra beyond one inch.', '$115', '90 min'],
  ['Power Your Personality', 'All-over color, ammonia-free.', '$165', '105 min'],
  ['Toner and gloss', 'A botanical gloss to refresh tone and shine.', '$55', '30 min'],
  ['Brighten Your Aura', 'Face-framing highlights, soft or bold.', 'from $80', '75 min'],
  ['True Enlightenment', 'Partial foils or balayage.', 'from $165', '120 min'],
  ['High Vibration', 'Full highlights.', 'from $225', '150 min'],
]
const TREATMENTS: Line[] = [
  ['Be Balanced scalp spa', 'Steam, exfoliation and a long scalp massage.', 'from $120', '60 min'],
  ['Replenish and Rejuvenate', 'A deep conditioning treatment, with any service.', '$25', '15 min'],
]
const BODY: Line[] = [
  ['Intuitive Massage · Return', 'Reiki and intuitive touch.', '$125', '60 min'],
  ['Intuitive Massage · Restore', 'Reiki and intuitive touch, unhurried.', '$145', '75 min'],
  ['Intuitive Massage · Embodiment', 'Reiki, intuitive touch and sound healing.', '$175', '90 min'],
  ['Red light therapy', 'Fifteen quiet minutes under the panel.', '$25', '15 min'],
]
const HEALING: Line[] = [
  ['Reiki healing', 'Breathwork, intuitive insight and channeled Reiki.', 'from $95', '40 min'],
  ['Soul Rejuvenation', 'Chakra and aura clearing, cord cutting and messages.', 'from $175', '75 min'],
  ['Stepping Into Your Frequency', 'A one-to-one session to meet where you are going.', '$160', '60 min'],
  ['Throat chakra clearing', 'For the words that have been waiting.', '$45', '30 min'],
  ['Energy healing add-on', 'Add to any salon or spa service.', 'from $25', '15 min'],
]
/** A whole page's services as one Service menu (LIVE-3856): one section per group, the chips at the top jump to each, and every
 *  row carries its own Book button into the booking page. */
const serviceMenu = (eyebrow: string, title: string, lead: string, groups: [string, Line[]][], extra: Record<string, unknown> = {}) => role('RoleOfferings', {
  variant: 'menu', eyebrow, title, lead, actionLabel: '', actionHref: '', live: false,
  items: groups.flatMap(([group, lines]) => lines.map(([t, body, price, meta]) => ({ title: t, body, price, meta, href: BOOK, label: 'Book', group, image: '' }))), ...extra,
})
const note = (noteLabel: string, text: string, extra: Record<string, unknown> = {}) => role('RoleStory', {
  variant: 'center', eyebrow: '', title: '', lead: '', quote: '', image: '', alt: '', layout: flush,
  items: [], noteLabel, note: text, ...none, ...extra,
})

/** The plans (site audit §4). */
const PLANS = [
  { name: 'Color Touch-Up', price: '$90', per: '/ month', blurb: 'One root touch-up a month.', features: 'One root touch-up each month\n10% off every other service\n10% off Innersense retail', badge: 'Saves $17', featured: true, label: 'Join', href: SHOP },
  { name: 'Scalp Spa', price: '$85', per: '/ month', blurb: 'A Be Balanced scalp spa with blowout each month.', features: 'One scalp spa with blowout\n10% off retail', badge: '', featured: false, label: 'Join', href: SHOP },
  { name: 'Intuitive Massage', price: '$95', per: '/ month', blurb: 'One Reiki-infused massage a month.', features: 'One 60 minute Intuitive Massage\nSaves $30 a month', badge: '', featured: false, label: 'Join', href: SHOP },
]
const PACKAGES = [
  { name: 'The Journey', price: '$2,222', per: 'program', blurb: 'Three months of soul work, in person or online.', features: 'Releasing conditioning and energetic trauma\nEmotional work with Sharla\nTools to carry it home', badge: 'Saves $618', featured: true, label: 'Ask about it', href: ASK },
  { name: 'Scalp Spa package', price: '$380', per: 'four visits', blurb: 'Buy three, the fourth is ours.', features: 'Four Be Balanced scalp spas\nSaves $100', badge: '', featured: false, label: 'Ask to buy', href: ASK },
  { name: 'Rooting package', price: '$360', per: 'four visits', blurb: 'Four color touch-ups.', features: 'Four Rooting Your Inner Self\nSaves $100', badge: '', featured: false, label: 'Ask to buy', href: ASK },
  { name: 'Massage package', price: '$375', per: 'four visits', blurb: 'Buy three 60 minute massages, the fourth is ours.', features: 'Four Intuitive Massages\nSaves $125', badge: '', featured: false, label: 'Ask to buy', href: ASK },
]

/** The people (site audit §6), in their own words where the site has them. */
/** The team's own portraits, from the studio's own site (shearkarma.com /meet-the-practitioners and /salon-team, where each photo's
 *  alt text or placement names the person). They stay on the Wix CDN, which next.config.ts allows for Spaces built from a Wix site,
 *  until the owner uploads her own; served as a 4:5 crop for the arched portrait. */
const WIX = (id: string) => `https://static.wixstatic.com/media/${id}/v1/fill/w_640,h_800,al_c,q_85,enc_auto/${id}`
const PORTRAIT = {
  sharla: WIX('957034_fa74466cc0b049a082799e224ad53a0f~mv2.jpeg'),
  april: WIX('957034_a510aede3dd84fc69463c82eaafd94da~mv2.jpg'),
  chrystal: WIX('957034_7658779d880147c3905dc36b0a2d5f06~mv2.png'),
  kacie: WIX('a5ae71_47273f7a82ca4c2f8edb2f77d79d902b~mv2.jpg'),
  juliana: WIX('957034_d56d87ad03f84779b101ae89b909ddf5~mv2.jpeg'),
  michelleRene: WIX('a5ae71_ce5439ee0ccd4bb68213eecddc32e0eb~mv2.jpg'),
  michelleBulda: WIX('a5ae71_1c0d006f1a0547f7a01700b8fab1b6bc~mv2.webp'),
} as const

const SALON_TEAM = [
  { name: 'Sharla Fagan', role: 'Founder · color and soul healing', bio: 'About thirty years in salons. Certified Emotional Intelligence Life Coach, Jikiden Reiki practitioner and Berkeley Psychic Institute teacher.', photo: PORTRAIT.sharla, href: '' },
  { name: 'April Kisselburg', role: 'Stylist', bio: 'Twenty years behind the chair, and the signature shampoo massage people come back for.', photo: PORTRAIT.april, href: '' },
  { name: 'Luna De Souza', role: 'Stylist and healer', bio: 'Energy healing, bodywork and Reiki.', photo: '', href: '' },
]
const COLLECTIVE = [
  { name: 'Chrystal Higgins', role: 'LMT · Reiki Master Teacher', bio: 'Intuitive massage and Reiki.', photo: PORTRAIT.chrystal, href: '' },
  { name: 'Kacie Lee Sears', role: 'My Healing Heart', bio: 'Heart healing, grief and boundaries, and Peace of Heart ritual jewellery.', photo: PORTRAIT.kacie, href: '' },
  { name: 'Juliana Robey', role: 'Embodiment and relationship coach', bio: 'Hatha yoga, breathwork, somatics, couples work and women’s circles. RYT-200.', photo: PORTRAIT.juliana, href: '' },
  { name: 'Michelle René', role: 'Soulful Massage', bio: 'Thirty-five years of bodywork.', photo: PORTRAIT.michelleRene, href: '' },
  { name: 'Michelle Bulda', role: 'Yoga, Reiki and sound', bio: 'Yoga, Reiki and sound healing.', photo: PORTRAIT.michelleBulda, href: '' },
  { name: 'Luna De Souza', role: 'Stylist and healer', bio: 'Energy healing, bodywork and Reiki.', photo: '', href: '' },
]

const HOURS = 'Mon 1 to 6 · Tue and Wed 10 to 7 · Thu 10 to 6 · Fri and Sat 10 to 5 · Sun closed'
const POLICY = 'Please give 24 hours’ notice to change or cancel. Late cancellations and no-shows are charged 30% of the service. Reminders come by text or email.'
const PRICING = 'Prices reflect time, product and technique. Extra time is billed hourly, so please mention long or thick hair when you book. A $2 eco fee per service funds salon-waste recycling with Green Circle Salons.'

/** The closing call every page ends on: the forest band. */
const closing = (title = 'Come home *to yourself.*', lead = 'Book a visit, or start with a conversation.') => role('RoleCta', {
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
    variant: 'full', eyebrow: 'Salon · Spa · Healing', title: 'Come home *to yourself.*',
    lead: 'A non-toxic salon, spa and healing house in Carlsbad. Clean beauty, deep rest and energy work, under one roof since 2011.',
    image: HERO, alt: 'A woman in a soft knit sweater among tall green grasses', focus: '30% 30%',
    primaryLabel: 'Book a visit', primaryHref: BOOK, secondaryLabel: 'Our story', secondaryHref: '~/story',
  })
  const doors = role('RoleOfferings', {
    variant: 'cards', eyebrow: 'Holistic services', title: 'Care for the hair, *the body and the spirit.*',
    lead: 'Non-toxic salon work, massage and energy healing under one roof in Carlsbad.', actionLabel: '', actionHref: '', live: false,
    items: [
      { title: 'The salon', body: 'Non-toxic color and cuts with Innersense, Cezanne and Curl Cult.', price: '', href: '~/salon', image: HERO, kicker: 'Hair and color' },
      { title: 'Spa and body', body: 'Intuitive massage with Reiki, scalp spa and red light.', price: '', href: '~/spa', image: LEAF, kicker: 'Rest' },
      { title: 'Healing', body: 'Reiki, Soul Rejuvenation and one-to-one sessions in the sanctuary.', price: '', href: '~/healing', image: PROFILE, kicker: 'Energy work' },
    ],
  })
  const rooted = role('RoleStatement', {
    variant: 'band', tone: 'band', eyebrow: 'Rooted in sustainability', title: 'The first certified green salon *in North County San Diego.*',
    lead: 'Non-toxic since 2011. Our hair, foils, color tubes and packaging are recovered with Green Circle Salons instead of going to landfill.',
    primaryLabel: 'Our practices', primaryHref: '~/story', secondaryLabel: '', secondaryHref: '',
    items: [{ text: 'Non-toxic, organic since day one' }, { text: 'Up to 95% of salon waste recovered' }, { text: 'Certified California Green Business' }],
  })
  const next = role('RoleGatherings', {
    variant: 'rows', eyebrow: 'In the sanctuary', title: 'Come to *the next one.*', lead: '', live: true, count: 3, image: '', alt: '',
    empty: 'New sound baths and circles are on the way. Join the letter to hear first.', actionLabel: 'Every gathering', actionHref: '~/gatherings', items: [],
  })
  const kind = role('RoleProof', {
    variant: 'quote', eyebrow: 'Kind words', title: '', lead: '',
    items: [{ quote: 'Sharla is so conscientious about the products she uses. My hair is so much healthier because of her recommendations, and the whole salon just feels good.', name: 'Belinda C.', role: 'Color and gloss guest', photo: '', rating: 5 }],
    stats: [],
  })
  const plans = role('RoleMembership', { variant: 'tiers', eyebrow: 'Memberships', title: 'A little care, *every month.*', lead: 'Cancel with a month’s notice. Members save 10% on retail.', items: PLANS })
  const inside = role('RoleGallery', {
    variant: 'mosaic', eyebrow: 'Inside the studio', title: 'A look *inside.*', lead: '', actionLabel: 'Visit us', actionHref: '~/visit',
    items: [{ image: HERO, alt: 'A guest among tall grasses', caption: 'Golden hour' }, { image: LEAF, alt: 'Long green leaf blades', caption: '' }, { image: PROFILE, alt: 'A guest smiling in the evening light', caption: '' }],
  })
  const letter = role('RoleLetter', {
    variant: 'card', eyebrow: 'Letters', title: 'A slower note, *once a month.*', lead: 'Seasonal rituals, Collective gatherings and the odd open appointment. Nothing more.',
    form: true, field: 'Email address', primaryLabel: 'Join the letter', primaryHref: '', note: 'One letter a month. Leave any time.',
  })

  // SALON
  const salonIntro = role('RoleHero', {
    variant: 'split', eyebrow: 'The salon', title: 'Non-toxic color, *beautiful hair.*',
    lead: 'Every color is ammonia-free, vegan and cruelty-free, and every visit begins with a consultation and ends with a Karmic Ritual.',
    image: PROFILE, alt: 'A guest with soft, sunlit hair', focus: 'center 30%', primaryLabel: 'Book the salon', primaryHref: BOOK, secondaryLabel: '', secondaryHref: '',
  })
  const rituals = role('RoleSteps', {
    variant: 'grid', eyebrow: 'With every visit', title: 'Karmic *Rituals.*', lead: 'Complimentary, chosen for you at the end of every service.',
    items: [
      { title: 'Essential oils', body: 'Stress Free, Relaxation, Energizing or Prosperity.' },
      { title: 'Soul stones', body: 'Grounding, creativity, emotional stress relief, unconditional love, communication, awareness or intuition.' },
      { title: 'Frequency healing', body: 'Binaural beats tuned to the intention you set.' },
    ],
  })
  const innersense = role('RoleStory', {
    variant: 'split', eyebrow: 'What we use', title: 'Innersense, *and nothing harsh.*', lead: '',
    quote: '', image: LEAF, alt: 'Green leaf blades',
    items: [
      { text: 'We are the exclusive salon for Innersense Organic Beauty: Color Purity color and Innersense haircare, rich in shea butter, mosqueta rose oil, moringa, goji berry, lilac and tamanu oil.' },
      { text: 'Free from ammonia, parabens, PPD, resorcinol, phthalates, gluten, soy, silicones, sulphates and synthetic fragrance. Keratin is Cezanne, formaldehyde-free; perms are Curl Cult, vegan.' },
    ],
    ...none,
  })
  const salonTeam = role('RolePeople', { variant: 'grid', eyebrow: 'The salon team', title: 'Who will *care for you.*', lead: '', items: SALON_TEAM })

  // SPA AND BODY
  const spaIntro = intro('Spa and body', 'Rest, *all the way down.*', 'Intuitive massage with Reiki, scalp spa and red light, in a quiet room at the back of the studio.')
  const massagePlan = role('RoleMembership', {
    variant: 'tiers', eyebrow: 'Keep it going', title: 'Massage, *every month.*', lead: '',
    items: [PLANS[2], { ...PACKAGES[3], label: 'See the packages', href: SHOP }],
  })

  // HEALING
  const sanctuary = role('RoleStory', {
    variant: 'split', eyebrow: 'The sanctuary', title: 'A room for *the inner work.*', lead: '', quote: '', image: PROFILE, alt: 'A guest in evening light',
    items: [
      { text: 'Behind the salon is a massage room and a sanctuary for breathwork, sound baths and one-to-one healing. Sharla and the Collective hold the space.' },
      { text: 'Come for a single session, add energy healing to any salon or spa visit, or walk the three-month Journey.' },
    ],
    ...none,
  })
  const journey = role('RoleMembership', { variant: 'spotlight', eyebrow: 'The program', title: 'The *Journey.*', lead: 'Three months of soul work, in person or online.', items: [PACKAGES[0]] })
  const meditation = role('RoleGatherings', {
    variant: 'rows', eyebrow: 'Thursday meditation', title: 'Sit *with us.*', lead: 'Guided meditation most Thursdays: Balance, a Synchronicity cacao circle, and Encompass on the full moon by Zoom.',
    live: true, count: 4, image: '', alt: '', empty: 'The next circles are being set. Join the letter to hear first.', actionLabel: '', actionHref: '', items: [],
  })

  // THE COLLECTIVE
  const collectiveIntro = intro('The Collective', 'Practitioners who *share our rooms.*', 'Independent healers and bodyworkers, each with their own practice, under one roof.')
  const collective = role('RolePeople', { variant: 'grid', eyebrow: '', title: '', lead: '', layout: flush, items: COLLECTIVE })
  const practise = role('RoleStatement', {
    variant: 'band', tone: 'band', eyebrow: 'Practise here', title: 'Join the Holistic Healing *Collective.*',
    lead: '$49 a month for practitioners: the event space at $50 an hour off, the healing room at $20 an hour, marketing support, priority booking, free setup time, key-code access and 20% off services.',
    primaryLabel: 'Ask about joining', primaryHref: ASK, secondaryLabel: '', secondaryHref: '', items: [],
  })

  // GATHERINGS
  const gatherIntro = intro('Gatherings', 'Sound, circles *and training.*', 'Sound baths, meditation, women’s circles, couples workshops and Reiki certification, in the sanctuary.')
  const calendar = role('RoleGatherings', {
    variant: 'rows', eyebrow: '', title: '', lead: '', live: true, count: 12, image: '', alt: '', layout: flush,
    empty: 'New dates are on the way. Join the letter to hear first.', actionLabel: '', actionHref: '', items: [],
  })
  // The gatherings the studio holds through the year without a fixed calendar (site audit §5): each row asks for the next date,
  // so the page is never empty while the calendar above fills from the Space's own events.
  const yearRound = role('RoleOfferings', {
    variant: 'menu', eyebrow: 'Through the year', title: 'Ask for *the next date.*', lead: 'These come round again and again. Ask and we will tell you when the next one is.',
    actionLabel: '', actionHref: '', live: false,
    items: ([
      ['Sound and meditation', 'New Moon Sound Bath', 'Sound and stillness on the new moon.', 'Monthly'],
      ['Sound and meditation', 'Charity Sound Bath', 'A sound bath held for a cause.', ''],
      ['Sound and meditation', 'Thursday meditation', 'Balance, a Synchronicity cacao circle, and Encompass on the full moon by Zoom.', 'Most Thursdays'],
      ['Circles and workshops', 'Coffee and Conscious Conversation', 'A conversation circle with Juliana.', 'Monthly'],
      ['Circles and workshops', 'Women’s circles', 'Circles for women, to sit and share.', ''],
      ['Circles and workshops', 'Couples workshops', 'Workshops for two.', ''],
      ['Training', 'Reiki certification', 'Level 1 training in the sanctuary, with payment plans.', 'One day'],
    ] as const).map(([group, title, body, meta]) => ({ title, body, price: '', meta, href: ASK, label: 'Ask for the next date', group, image: '' })),
  })
  const rental = role('RoleBusiness', {
    variant: 'list', eyebrow: 'Rent the space', title: 'Hold your gathering *here.*', lead: '$100 an hour. Ask for a date and we will write back within a day.',
    items: [
      { name: 'The room', body: 'Mood lighting, heat and air, water and tea.' },
      { name: 'Seats and mats', body: 'Chairs, tables, 12 yoga mats and 12 blankets.' },
      { name: 'Sound and screen', body: 'Bluetooth speakers, WiFi and a projector.' },
      { name: 'For the Collective', body: 'Members rent the event space at $50 an hour off and the healing room at $20 an hour.' },
    ],
  })

  // MEMBERSHIPS AND GIFTS
  const memIntro = intro('Memberships and gifts', 'A little care, *every month.*', 'Three memberships, four packages and gift cards for someone you love.')
  // On this page a Join opens the form (the page is already the plans); the Space's own tiers, once set, take the cards and their
  // buttons join on the site.
  const memberships = role('RoleMembership', { variant: 'tiers', eyebrow: 'Memberships', title: '', lead: '', layout: flush, items: PLANS.map((p) => ({ ...p, href: ASK })) })
  // The packages and gift cards are the Space's own products (LIVE-3882): each card opens its product page on the site, where it is
  // bought with an email. The typed rows below stand in only until the Space's products are connected.
  const packages = role('RoleBooking', {
    variant: 'cards', eyebrow: 'Packages', title: 'Buy a few, *the next is ours.*', lead: '', actionLabel: '', actionHref: '', packages: true,
    items: PACKAGES.map((k) => ({ title: k.name, day: '', body: k.blurb, includes: k.features, price: k.price, priceLabel: 'Package', badge: k.badge, label: k.label, href: k.href })),
  })
  const gifts = role('RoleShop', {
    live: true, variant: 'grid', eyebrow: 'Gift cards', title: 'Give *a visit.*', lead: 'Sent by email on the day you choose, with your message. Sales are final.', actionLabel: '', actionHref: '',
    items: ['$50', '$75', '$100', '$200'].map((v) => ({ name: v, price: 'Gift card', image: '', badge: '', href: ASK })).concat([{ name: 'Any amount', price: 'Gift card', image: '', badge: '', href: ASK }]),
  })

  // OUR STORY
  const storyIntro = role('RoleStory', {
    variant: 'split', eyebrow: 'Our story', title: 'Good karma, *inside and out.*', lead: '', quote: '', image: PROFILE, alt: 'A guest in evening light',
    items: [
      { text: 'Sharla Fagan opened Shear Karma in 2011 with a simple promise: beauty that never costs your health or the planet’s.' },
      { text: 'Every color is ammonia-free, vegan and cruelty-free. Every visit begins with a consultation and ends with a Karmic Ritual.' },
    ],
    ...none,
  })
  const karma = role('RoleStory', {
    variant: 'center', eyebrow: 'What is karma', title: 'What you give *comes back.*', lead: '', quote: 'Shear Karma: changing lives one hair at a time.', image: '', alt: '',
    items: [{ text: 'Karma is the simple idea that care returns. We try to leave every guest, every practitioner and every bit of the planet a little better than we found them.' }],
    ...none,
  })
  const proofs = role('RoleStats', {
    variant: 'band', tone: 'band', eyebrow: 'Recognised', title: 'Kept *honestly.*', lead: '',
    items: [
      { value: '2011', label: 'Non-toxic since day one', note: '' },
      { value: '95%', label: 'Of salon waste recovered with Green Circle Salons', note: '' },
      { value: '1st', label: 'Certified green salon in North County San Diego', note: '' },
      { value: '2026', label: 'Kindness Certified Company', note: '' },
    ],
  })
  // The journal (LIVE-3884): the entries the old site kept under /post, on the site's own Journal page. Our Story shows them
  // as doors to that page; the page itself lists them.
  const ENTRIES = [
    { title: 'Your hair is not a casualty', kind: 'Journal', meta: 'August 2025', image: PROFILE },
    { title: 'The Kind Company Inspiration Award', kind: 'News', meta: 'March 2024', image: LEAF },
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
  const visitIntro = intro('Visit', 'Find *the door.*', 'Suite B, right on Pio Pico Drive, with free parking outside.')
  const findUs = role('RoleLocations', {
    variant: 'card', eyebrow: '', title: '', lead: '', layout: flush,
    address: '2810 Pio Pico Drive, Suite B, Carlsbad, CA 92008', areas: 'Carlsbad, Oceanside, Encinitas and the rest of North County San Diego',
    primaryLabel: 'Get directions', primaryHref: 'https://maps.google.com/?q=2810+Pio+Pico+Dr+Suite+B+Carlsbad+CA+92008',
    items: [{ label: 'Hours', value: HOURS }, { label: 'Phone', value: '(760) 402-5844' }, { label: 'Email', value: 'hello@shearkarma.com' }],
  })
  const policy = note('Good to know', POLICY)
  const firstVisit = role('RoleFirstVisit', {
    variant: 'grid', eyebrow: 'Your first visit', title: 'What *to expect.*', lead: 'Nothing is a surprise here.',
    items: [
      { title: 'Before', body: 'No prep needed. Arrive ten minutes early to settle in with tea.' },
      { title: 'At the door', body: 'Sharla or April says hello and walks you through the space.' },
      { title: 'During', body: 'Every first service begins with a conversation about what you want to feel.' },
      { title: 'After', body: 'A Karmic Ritual to close, and notes on care to take home.' },
    ],
  })
  const ask = role('RoleContact', {
    variant: 'split', eyebrow: 'Ask a question', title: 'Write *to us.*', lead: 'Ask about a booking, a membership, a gift card or the space. A person will answer.',
    items: [{ label: 'Phone', value: '(760) 402-5844', href: 'tel:+17604025844' }, { label: 'Email', value: 'hello@shearkarma.com', href: 'mailto:hello@shearkarma.com' }],
    form: true, topics: 'A booking\nA membership, package or gift card\nSpace rental\nThe Collective\nSomething else', primaryLabel: 'Send', primaryHref: '', secondaryLabel: '', secondaryHref: '', note: '',
  })
  const faq = role('RoleFaq', {
    variant: 'split', eyebrow: 'Questions', title: 'Before you *come in.*', lead: 'Anything else, write to us and a person will answer.', live: false,
    items: [
      { question: 'Are your products really non-toxic?', answer: 'Yes. We have used organic, ammonia-free color and clean products since 2011.' },
      { question: 'What is your cancellation policy?', answer: POLICY },
      { question: 'Is there parking?', answer: 'Yes, free parking right outside Suite B.' },
      { question: 'Can I pay over time?', answer: 'Bookings from $50 to $4,000 can be paid over time with Buy Now, Pay Later at checkout.' },
      { question: 'Can I buy a gift card?', answer: 'Yes: $50, $75, $100, $200 or your own amount, sent by email on the day you choose.' },
    ],
  })

  const seo = (title: string, description: string) => ({ title, description })
  return [
    { slug: 'home', label: 'Home', seo: seo('Shear Karma · Non-toxic salon, spa and healing in Carlsbad', 'A non-toxic salon, spa and healing house in Carlsbad, North County San Diego. Clean color, intuitive massage and energy work since 2011.'), blocks: bands([hero, doors, rooted, next, kind, plans, inside, letter, closing()]) },
    { slug: 'salon', label: 'Salon', seo: seo('The salon', 'Non-toxic cuts and color with Innersense, Cezanne and Curl Cult in Carlsbad. Every visit ends with a Karmic Ritual.'), blocks: bands([salonIntro, serviceMenu('The menu', 'Cuts, color and *care.*', 'Every service begins with a consultation and ends with a Karmic Ritual.', [['Cuts and styling', HAIR], ['Color', COLOUR], ['Scalp and hair care', TREATMENTS]]), note('Pricing notes', PRICING), rituals, innersense, salonTeam, closing()]) },
    { slug: 'spa', label: 'Spa and body', seo: seo('Spa and body', 'Intuitive massage with Reiki, scalp spa and red light therapy in Carlsbad.'), blocks: bands([spaIntro, serviceMenu('', '', '', [['Massage and body', BODY], ['Scalp spa', TREATMENTS.slice(0, 1)]], { layout: flush }), note('About energy work', SHEAR_CARE_NOTE), massagePlan, closing()]) },
    { slug: 'healing', label: 'Healing', seo: seo('Healing', 'Reiki, Soul Rejuvenation and one-to-one energy healing in the Shear Karma sanctuary, Carlsbad.'), blocks: bands([sanctuary, serviceMenu('Sessions', 'Healing *sessions.*', '', [['', HEALING]]), note('About energy work', SHEAR_CARE_NOTE), journey, meditation, closing()]) },
    { slug: 'collective', label: 'The Collective', seo: seo('The Collective', 'The practitioners who share the Shear Karma rooms: massage, Reiki, breathwork, yoga, sound and heart healing.'), blocks: bands([collectiveIntro, collective, practise, closing('Practise *with us.*', 'Ask about a room, or book with one of the Collective.')]) },
    { slug: 'gatherings', label: 'Gatherings', seo: seo('Gatherings', 'Sound baths, meditation circles, workshops and Reiki training at Shear Karma, and the event space to rent.'), blocks: bands([gatherIntro, calendar, yearRound, rental, closing('Hold your gathering *here.*', 'Ask for a date and we will write back within a day.')]) },
    { slug: 'memberships', label: 'Memberships', seo: seo('Memberships and gifts', 'Shear Karma memberships, packages and gift cards: color, scalp spa, massage and The Journey.'), blocks: bands([memIntro, memberships, packages, gifts, closing()]) },
    { slug: 'story', label: 'Our story', seo: seo('Our story', 'Shear Karma: a non-toxic salon since 2011, the first certified green salon in North County San Diego.'), blocks: bands([storyIntro, karma, proofs, journal, closing()]) },
    { slug: 'journal', label: 'Journal', seo: seo('Journal', 'Notes on slow beauty from Shear Karma: stories and news from the non-toxic salon, spa and healing house in Carlsbad.'), blocks: bands([journalIntro, entries, letter, closing()]) },
    { slug: 'visit', label: 'Visit', seo: seo('Visit', 'Shear Karma, 2810 Pio Pico Drive, Suite B, Carlsbad. Hours, parking, the cancellation policy and how to reach us.'), blocks: bands([visitIntro, findUs, policy, firstVisit, ask, faq]) },
  ]
}

export function shearSiteKit(): SiteKit {
  return {
    id: 'shear-site', version: 1, theme: 'Shear', niche: 'general', label: 'Shear Karma · the designed site',
    description: 'The pages designed for Shear Karma: Home, Salon, Spa and Body, Healing, The Collective, Gatherings, Memberships, Our Story, Journal and Visit.',
    accent: SHEAR_ACCENTS.sage.day.accent,
    chrome: { tagline: 'Salon · Spa · Healing', cta: { label: 'Book', href: '/book' } },
    pages: pages(),
  }
}
