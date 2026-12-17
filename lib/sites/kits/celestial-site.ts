import { layoutDefault } from '@/lib/page-editor/layout'
import { CELESTIAL_ACCENTS } from '@/lib/theme/celestial'
import type { KitPage, SiteKit } from './types'

// THE CELESTIAL KIT (`celestial-general`, LIVE-4341): the public Celestial theme's starter site, for anyone who gathers people round
// a table as the seasons turn (a supper club, a seasonal circle, a long-table dinner series). It is the generic twin of the private
// Celestial Table pages (components/sites/celestial-table-pages.ts), which are a fixed template for one Program; this kit is built
// from the shared role blocks instead, so the owner edits every word and photo in the editor, and the Celestial skin
// (components/sites/celestial-css.ts) dresses each one in parchment, gilt and the season's accent.
//
// NEUTRAL BY DESIGN: no client names, places, feast names or dates. Gatherings come live from the Space's own events; the words
// are placeholders the owner rewrites. The ten photos are the theme's own table photos (owner ruling 2026-12-16), shared with the
// private theme, never copied.
//
// EVERY DOOR STAYS ON THE SITE: each link is a `~/` address the site mapper resolves to the site's own page (siteLocalHref), so
// "Save a seat" lands on the Gatherings page and "Ask a question" on the Questions page's form.
//
// HOUSE VOICE (docs/marketing/voice-and-language-guide.md): no em dashes, no exclamation marks, no emoji.

type Block = KitPage['blocks'][number]

const PHOTO = (name: string) => `/sites/celestial-table/photos/${name}.jpg`
const P = {
  table: PHOTO('solstice-table'),
  bread: PHOTO('bread-pass'),
  candles: PHOTO('candles-table'),
  talk: PHOTO('conversation-table'),
  stars: PHOTO('under-the-stars'),
  card: PHOTO('place-card'),
  moon: PHOTO('moon-table'),
  spring: PHOTO('spring-garden'),
  summer: PHOTO('summer-sunset'),
  autumn: PHOTO('autumn-laughter'),
} as const

const role = (type: string, props: Record<string, unknown>): Block => ({ type, props: { variant: '', tone: '', ...props } })
/** A section that sits right under the one before it (a page intro). */
const flush = { ...layoutDefault, spaceTop: 'none' }
const none = { primaryLabel: '', primaryHref: '', secondaryLabel: '', secondaryHref: '' }
/** The next gatherings, on the site. */
const SEAT = '~/gatherings'
/** The contact form, on the Questions page. */
const ASK = '~/questions'
/** Joining for the year, on the site. */
const JOIN = '~/membership'

const intro = (eyebrow: string, title: string, lead: string) => role('RoleHero', { variant: 'minimal', eyebrow, title, lead, image: '', alt: '', ...none })
/** The closing call every page ends on: the night band over the table under the stars. */
const closing = (title = 'Come to *the table.*', lead = 'There is someone at the next gathering you have not met yet.') => role('RoleCta', {
  variant: 'band', tone: 'band', eyebrow: 'When you are ready', title, lead,
  primaryLabel: 'Save a seat', primaryHref: SEAT, secondaryLabel: 'Ask a question', secondaryHref: ASK,
})
const letter = role('RoleLetter', {
  variant: 'card', eyebrow: 'Notes', title: 'A short note *as each season turns.*', lead: 'The next dates and a word about the table. Nothing more.',
  form: true, field: 'Email address', primaryLabel: 'Send me the notes', primaryHref: '', note: 'A few notes a year. Leave any time.',
})

/** Plain sections alternate parchment and the sunken surface, so a page reads as bands; a band or full hero breaks the rhythm. */
function bands(blocks: Block[]): Block[] {
  let sunk = true
  return blocks.map((b, i) => {
    const props = b.props as Record<string, unknown>
    const layout = props.layout as { spaceTop?: string } | undefined
    if (props.tone === 'band' || (b.type === 'RoleHero' && props.variant === 'full')) { sunk = true; return b }
    if (!(i > 0 && layout?.spaceTop === 'none')) sunk = !sunk
    if (props.tone) { sunk = props.tone === 'surface'; return b }
    return sunk ? { ...b, props: { ...props, tone: 'surface' } } : b
  })
}

const STEPS = [
  { title: 'Someone passes you the bread', body: 'Every dish is shared, so the first conversation starts with “could you pass that?”' },
  { title: 'The room slows down', body: 'Candles lit, phones away, nowhere else to be.' },
  { title: 'You get asked something real', body: 'One honest question goes round the table. You can always pass.' },
  { title: 'You leave known', body: 'Everyone names what they are taking home. You arrive knowing no one and leave knowing the table.' },
]
const FAQ = [
  { question: 'Can I come on my own?', answer: 'Yes. Most people do. The host seats newcomers together and beside someone who has been before.' },
  { question: 'Do I have to answer the questions?', answer: 'Never. You can always pass. Listening is a full part of the evening.' },
  { question: 'What happens on the night?', answer: 'The host opens the evening, a seasonal meal is shared, a few questions go round the table, and the host closes it. About three hours.' },
  { question: 'Can you handle dietary needs?', answer: 'Tell us when you save your seat. Every menu has a vegetarian path and something without alcohol.' },
  { question: 'Where is it held?', answer: 'The place is shown on each gathering. The exact address comes a day or two before.' },
  { question: 'What does it cost?', answer: 'Each gathering shows its seat price. Members of the year pay less for every seat.' },
]
const PLANS = [
  { name: 'One evening', price: 'Per seat', per: '', blurb: 'A seat at one table, one night.', features: 'A seasonal meal, shared\nA few good questions\nCome alone, most people do', badge: '', featured: false, label: 'Save a seat', href: SEAT },
  { name: 'Your seat, all year', price: 'Monthly', per: '', blurb: 'Every gathering of the year, with the same table of people.', features: 'The same faces, every season\nA lower price on every seat\nHost an evening yourself, if you like', badge: 'Most loved', featured: true, label: 'Join the year', href: JOIN },
]

function pages(): KitPage[] {
  // HOME
  const hero = role('RoleHero', {
    variant: 'center', eyebrow: 'Seasonal gatherings · your town', title: 'Come for dinner. *Stay for the people.*',
    lead: 'A small table that gathers as the seasons turn. Strangers at the first evening. Before long, the people who ask how you really are.',
    image: P.table, alt: 'Friends laughing along a long candlelit table', focus: '30% 50%',
    primaryLabel: 'Save a seat', primaryHref: SEAT, secondaryLabel: 'How an evening goes', secondaryHref: '~/evening',
  })
  const why = role('RoleStatement', {
    variant: 'band', tone: 'band', eyebrow: 'Why we gather', title: 'Plenty of people to talk to. *Too few who know us.*',
    lead: 'Candlelight, a shared meal and the same faces each season. The turning year just gives us a reason to come back.',
    ...none, items: [{ text: 'A small table, never a crowd' }, { text: 'A shared seasonal meal' }, { text: 'The same faces, season after season' }],
  })
  const next = role('RoleGatherings', {
    variant: 'rows', eyebrow: 'At the table', title: 'The next *gatherings.*', lead: '', live: true, count: 3, image: '', alt: '',
    empty: 'The next dates are being set. Leave your email below to hear first.', actionLabel: 'Every gathering', actionHref: SEAT, items: [],
  })
  const how = role('RoleSteps', {
    variant: 'grid', eyebrow: 'Around the table', title: 'Strangers at seven, *friends by ten.*',
    lead: 'Most people come on their own. Here is what happens between sitting down and not wanting to leave.', items: STEPS,
  })
  const year = role('RoleGallery', {
    variant: 'mosaic', eyebrow: 'All year', title: 'Same table, *four seasons.*', lead: 'The faces stay. The light changes.', actionLabel: '', actionHref: '',
    items: [
      { image: P.spring, alt: 'Friends at a garden lunch with wildflowers in jars', caption: 'Spring' },
      { image: P.summer, alt: 'A long table in a field at sunset', caption: 'Summer' },
      { image: P.autumn, alt: 'A woman laughing at an autumn harvest table', caption: 'Autumn' },
      { image: P.talk, alt: 'Friends talking late at a candlelit kitchen table', caption: 'Winter' },
    ],
  })
  const kind = role('RoleProof', {
    variant: 'quote', eyebrow: 'From the table', title: '', lead: '',
    items: [{ quote: 'I came on my own and nervous. By dessert I was swapping numbers, and I have not missed an evening since.', name: 'A guest', role: 'At the table since spring', photo: '', rating: 5 }],
    stats: [],
  })

  // GATHERINGS
  const gatherIntro = intro('Gatherings', 'Every turn of the year, *we gather again.*', 'Each season sets the mood and the menu. Save a seat at the next one.')
  const calendar = role('RoleGatherings', {
    variant: 'rows', eyebrow: '', title: '', lead: '', live: true, count: 12, image: '', alt: '', layout: flush,
    empty: 'New dates are on the way. Leave your email below to hear first.', actionLabel: '', actionHref: '', items: [],
  })
  const seasons = role('RoleOfferings', {
    variant: 'cards', eyebrow: 'Through the year', title: 'Four seasons, *four kinds of evening.*', lead: 'Each gathering follows the season outside.',
    actionLabel: '', actionHref: '', live: false,
    items: [
      { title: 'Spring', body: 'Garden lunches and first light: a table for beginnings.', price: '', href: SEAT, image: P.spring, kicker: 'New starts' },
      { title: 'Summer', body: 'Long evenings outside, eating until the sun goes.', price: '', href: SEAT, image: P.summer, kicker: 'Long light' },
      { title: 'Autumn', body: 'Harvest plates and a long exhale.', price: '', href: SEAT, image: P.autumn, kicker: 'Harvest' },
      { title: 'Winter', body: 'Candlelit tables on the longest nights.', price: '', href: SEAT, image: P.candles, kicker: 'Candlelight' },
    ],
  })

  // THE EVENING
  const eveningIntro = role('RoleHero', {
    variant: 'split', eyebrow: 'The evening', title: 'A night that *brings you closer.*',
    lead: 'Twelve seats, one long table, about three hours. Here is how it goes.',
    image: P.candles, alt: 'A host lighting the candles on a set table', focus: '62% 50%', primaryLabel: 'Save a seat', primaryHref: SEAT, secondaryLabel: '', secondaryHref: '',
  })
  const evening = role('RoleOfferings', {
    variant: 'cards', eyebrow: '', title: '', lead: '', actionLabel: '', actionHref: '', live: false, layout: flush,
    items: [
      { title: 'Food that gets passed around', body: 'A seasonal meal served family style, so every plate starts a conversation.', price: '', href: '', image: P.bread, kicker: 'Shared plates' },
      { title: 'Conversation that goes somewhere', body: 'Low light, no hurry, and room for the things you do not usually say.', price: '', href: '', image: P.talk, kicker: 'Real talk' },
      { title: 'One candle, lit for all of us', body: 'We open with a single flame and close with each person naming what they carry forward.', price: '', href: '', image: P.card, kicker: 'Together' },
    ],
  })
  const steps = role('RoleSteps', { variant: 'grid', eyebrow: 'Around the table', title: 'From the first plate *to the last candle.*', lead: '', items: STEPS })
  const host = role('RoleStory', {
    variant: 'split', eyebrow: 'Your host', title: 'Someone keeps *the table.*', lead: '', quote: '', image: P.moon, alt: 'A table set under the moon',
    items: [
      { text: 'Every gathering has a host who sets the table, welcomes each guest by name and keeps the conversation kind.' },
      { text: 'Write a few lines here about who you are and why you started gathering people.' },
    ],
    ...none,
  })

  // JOIN
  const joinIntro = intro('Membership', 'Come once, *or keep your seat.*', 'The magic is in coming back. Join the year and sit with the same people season after season.')
  const plans = role('RoleMembership', { variant: 'tiers', eyebrow: '', title: '', lead: '', layout: flush, items: PLANS })
  const membersGet = role('RoleSteps', {
    variant: 'grid', eyebrow: 'Members of the year', title: 'What *keeping your seat* means.', lead: '',
    items: [
      { title: 'The same table', body: 'You are matched to a table and keep that seat for the year.' },
      { title: 'First choice of dates', body: 'Members hear about every gathering before anyone else.' },
      { title: 'A lower seat price', body: 'Every seat costs members less, all year.' },
    ],
  })

  // QUESTIONS
  const askIntro = intro('Questions', 'Before you *sit down.*', 'What people ask before their first evening.')
  const faq = role('RoleFaq', { variant: 'split', eyebrow: '', title: '', lead: '', live: false, layout: flush, items: FAQ })
  const ask = role('RoleContact', {
    variant: 'split', eyebrow: 'Ask a question', title: 'Write *to the host.*', lead: 'Ask about a seat, joining the year or hosting a table. A person will answer.',
    items: [], form: true, topics: 'A seat at a gathering\nJoining the year\nDietary needs\nSomething else', ...none, primaryLabel: 'Send', note: '',
  })

  const seo = (title: string, description: string) => ({ title, description })
  return [
    { slug: 'home', label: 'Home', seo: seo('Seasonal gatherings round one table', 'A small table that gathers as the seasons turn: a shared meal, candlelight and the same faces each season.'), blocks: bands([hero, why, next, how, year, kind, letter, closing()]) },
    { slug: 'gatherings', label: 'Gatherings', seo: seo('Gatherings', 'The next seasonal gatherings at the table. Save a seat at the next one.'), blocks: bands([gatherIntro, calendar, seasons, letter, closing()]) },
    { slug: 'evening', label: 'The evening', seo: seo('The evening', 'How an evening at the table goes: a shared seasonal meal, a few good questions and the same faces each season.'), blocks: bands([eveningIntro, evening, steps, host, closing()]) },
    { slug: 'membership', label: 'Membership', seo: seo('Membership', 'Come for one evening, or keep your seat at the table all year.'), blocks: bands([joinIntro, plans, membersGet, closing('Keep *your seat.*', 'Join the year, or start with one evening.')]) },
    { slug: 'questions', label: 'Questions', seo: seo('Questions', 'Answers to what people ask before their first evening at the table, and a way to ask the host.'), blocks: bands([askIntro, faq, ask]) },
  ]
}

export function celestialKit(): SiteKit {
  return {
    id: 'celestial-general', version: 1, theme: 'Celestial', niche: 'general',
    label: 'Seasonal gatherings',
    description: 'Five pages for a table that gathers as the seasons turn: the next dates, how an evening goes, joining the year and questions.',
    accent: CELESTIAL_ACCENTS[0].accent,
    chrome: { tagline: 'Seasonal gatherings', cta: { label: 'Save a seat', href: '/gatherings' } },
    pages: pages(),
  }
}
