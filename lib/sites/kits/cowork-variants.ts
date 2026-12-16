import { layoutDefault } from '@/lib/page-editor/layout'
import type { KitPage, SiteKit } from './types'

// THE CO-WORK KIT (`cowork-general`): the six pages of the Meld design export (Home, Ways to meet, About, Find a table, Join, Host),
// section for section and layout for layout, rebuilt from the shared role blocks so any owner edits every word and picture in the
// editor. The Co-Work skin (components/sites/cowork-css.ts) dresses each one in Meld's look. Owner 2026-12-16: "duplicate themes
// with the full kit, available in the theme store".
//
// GENERIC BY CONSTRUCTION. Nothing of Meld or Royal Temple comes across: no name, logo, photo, town, season date, person or quote.
// The words are neutral samples for any group that works side by side (a coworking table, a study hall, a makers' night, a writing
// group), written in the house voice (docs/marketing/voice-and-language-guide.md): plain, warm, no prices, no claims, no em dashes.
// `{{name|...}}` and `{{story|...}}` show the Space's own name and story once it has them (lib/spaces/content-slots.ts). The pictures
// are the five line drawings the theme ships (public/sites/cowork/illustrations), never a photograph of real people.
//
// LIVE SECTIONS read the Space's own rows: upcoming gatherings, its groups (Circles), its team, its questions. Until it has them, the
// sample rows below stand in on the editor canvas and the visitor sees nothing invented (the role blocks' own empty-live rule).

type Block = KitPage['blocks'][number]

const ART = (name: string) => `/sites/cowork/illustrations/${name}.svg`
const role = (type: string, props: Record<string, unknown>): Block => ({ type, props: { variant: '', tone: '', ...props } })
/** A section that sits right under the one before it (a page intro). */
const flush = { ...layoutDefault, spaceTop: 'none' }
const none = { primaryLabel: '', primaryHref: '', secondaryLabel: '', secondaryHref: '' }

const FIND = '~/find'
const HOST = '~/host'
const ASK = '~/find#ask'

const PROMISES = ['Free to join', 'Bring your laptop', 'Work side by side', 'Help each other out', 'Every kind of work', 'Your people'].map((text) => ({ text }))

const closing = () => role('RoleCta', {
  variant: 'center', eyebrow: 'Your move', title: 'Your people are *closer than you think.*',
  lead: 'Find a table near you, or start one with two friends this week.',
  primaryLabel: 'Find a table', primaryHref: FIND, secondaryLabel: 'Host one', secondaryHref: HOST,
})

function pages(): KitPage[] {
  // HOME
  const hero = role('RoleHero', {
    variant: 'split', eyebrow: '{{name|Work together, on purpose}}', title: 'Work beside *your people.*',
    lead: 'Free coworking for people who make things on their own. Groups meet in homes, shops and public spaces to work side by side, trade help and team up.',
    image: ART('circle-table'), alt: 'A drawing of people working around one table', focus: '',
    primaryLabel: 'Find a table', primaryHref: FIND, secondaryLabel: 'Host a coworking day', secondaryHref: HOST,
    facts: [{ value: 'Free', label: 'to join' }, { value: 'Side by side', label: 'cowork together' }, { value: 'One ask', label: 'every time' }],
  })
  const ticker = role('RoleStatement', { variant: 'ticker', eyebrow: '', title: 'Free to join. Bring your laptop.', lead: '', items: PROMISES, ...none })
  const how = role('RoleSteps', {
    variant: 'grid', eyebrow: 'How it works', title: 'Show up. Work. *Help out.*', lead: '',
    items: [
      { title: 'Find your table', body: 'A group near you, meeting in a home, a shop or a public space. The room sets the size.' },
      { title: 'Come and work', body: 'Bring your laptop and work side by side. Good company makes the work go better.' },
      { title: 'Help each other', body: 'Every gathering opens with the ask: what do you need, and who here can help?' },
    ],
  })
  const together = role('RoleBusiness', {
    variant: 'list', eyebrow: 'Working together', title: 'People who make things, *helping each other.*',
    lead: 'Groups meet in homes, shops and public spaces near you. Some are small, some are big: the room sets the size. What they share is how they help.',
    items: [
      { name: 'The ask', body: 'Every gathering opens with it: what do you need, who can help.' },
      { name: 'Intros', body: 'Meet the right person in town, not just anyone.' },
      { name: 'Referrals', body: 'Send each other work and keep it local.' },
      { name: 'Skill swaps', body: 'Trade what you know: books, design, pricing, tech.' },
      { name: 'Team up', body: 'Take on a job too big for one.' },
      { name: 'Show and tell', body: 'Share what you made and who helped.' },
    ],
  })
  const next = role('RoleGatherings', {
    variant: 'rows', eyebrow: 'What is on', title: 'Pull up *a chair.*', lead: '', live: true, count: 6, image: '', alt: '',
    empty: 'New dates are on the way. Find a table to hear first.', actionLabel: 'Find a table', actionHref: FIND,
    items: [
      { month: 'Mon', day: '01', title: 'Coworking day', time: 'Your host shares the time', place: 'Address comes with your RSVP', href: FIND },
      { month: 'Mon', day: '08', title: 'Coffee meetup', time: 'Your host shares the time', place: 'Address comes with your RSVP', href: FIND },
      { month: 'Mon', day: '15', title: 'Show and tell', time: 'Your host shares the time', place: 'Address comes with your RSVP', href: FIND },
    ],
  })
  const table = role('RoleStatement', {
    variant: 'band', tone: 'band', eyebrow: 'Working together', title: 'Better work happens *at a shared table.*',
    lead: 'Ask for an intro. Swap a skill. Team up on a job too big for one. This is where people help each other out.',
    primaryLabel: 'See how the ask works', primaryHref: '~/ways', secondaryLabel: '', secondaryHref: '', items: [],
  })
  const finder = role('RoleChapters', {
    variant: 'finder', eyebrow: 'Find a table', title: 'Near you, *or start one.*', lead: '', live: true, actionLabel: 'Start one', actionHref: HOST,
    items: [
      { name: 'Morning table', place: 'Downtown', body: 'Weekday mornings, heads down.', image: '', alt: '', href: FIND },
      { name: 'Library crew', place: 'Northside', body: 'In the community room.', image: '', alt: '', href: FIND },
      { name: 'Makers night', place: 'Old town', body: 'Evenings, laptops and tools.', image: '', alt: '', href: FIND },
    ],
  })
  const inside = role('RoleGallery', {
    variant: 'grid', eyebrow: 'Inside a table', title: 'Real rooms, *real work.*', lead: '', actionLabel: 'See more', actionHref: '~/about',
    items: [
      { image: ART('focus'), alt: 'A drawing of someone working with headphones on', caption: 'Heads down, side by side' },
      { image: ART('ask-round'), alt: 'A drawing of a group going round the table', caption: 'The ask' },
      { image: ART('lesson'), alt: 'A drawing of one person showing the room how they did it', caption: 'A short lesson' },
    ],
  })
  const ready = role('RoleCta', {
    variant: 'split', eyebrow: 'When you are ready', title: 'Starting something? *Your table has your back.*',
    lead: 'Breakouts and build teams are there when you need them: pricing, a first hire, a new venture with people you trust.',
    primaryLabel: 'Breakouts', primaryHref: '~/ways', secondaryLabel: 'Build teams', secondaryHref: '~/ways',
  })
  const faq = role('RoleFaq', {
    variant: 'split', eyebrow: 'Questions', title: 'Good *to know.*', lead: 'Still wondering? Write to us and a person will answer.', live: true,
    primaryLabel: 'Ask a question', primaryHref: ASK,
    items: [
      { question: 'Is it really free?', answer: 'Yes. Nobody pays at the table. Hosts give the room; members give their time and help.' },
      { question: 'Do I need a business to join?', answer: 'No. Side projects, freelancers, students, solo owners and whole teams all belong.' },
      { question: 'What happens at a gathering?', answer: 'It opens with the ask: what do you need, and who here can help. After that your host picks the format.' },
      { question: 'Where do groups meet?', answer: 'In homes, local shops and public spaces like libraries and community rooms. The room sets the size.' },
      { question: 'How long is it, and when?', answer: 'Your host shares the day and the time. Some tables meet every week, some once a month.' },
    ],
  })

  // WAYS TO MEET
  const waysIntro = role('RoleHero', { variant: 'minimal', eyebrow: 'Ways to meet', title: 'Pick the format. *Keep the ritual.*', lead: '', image: '', alt: '', primaryLabel: 'Find a table', primaryHref: FIND, secondaryLabel: '', secondaryHref: '' })
  const formats = role('RoleOfferings', {
    variant: 'list', eyebrow: 'Ways to meet', title: '', lead: 'Every format opens with the ask. Hosts choose the rest.', actionLabel: '', actionHref: '', live: false, layout: flush,
    items: ([
      ['Coworking day', 'Work side by side. The easiest way to sit next to someone long enough to help them.'],
      ['Coffee meetup', 'A short, steady check-in. Wins, asks and who needs what this week.'],
      ['Mixer', 'New faces from other tables and towns. The host guide has the run of show.'],
      ['Breakout', 'Someone who has done the thing walks the room through it: pricing, a first hire, getting paid.'],
      ['Build team', 'Two to five people making something together for a season.'],
      ['Show and tell', 'The end of a season. What you made, and who helped.'],
    ] as const).map(([title, body]) => ({ title, body, price: 'Free', href: FIND, image: '' })),
  })
  const firstTime = role('RoleFirstVisit', {
    variant: 'thread', eyebrow: 'Your first time', title: 'What *to expect.*', lead: 'No dues and no speed rounds. Bring your work and one ask.',
    items: [
      { title: 'Bring what you are working on', body: 'A laptop, a notebook, a problem. Anything counts.' },
      { title: 'Say your ask', body: 'One sentence: what you need right now. Nobody sells.' },
      { title: 'Work beside people', body: 'Coworking, a breakout, a mixer: your host picks the format.' },
      { title: 'Stay if you like', body: 'Trade numbers, pass help along, come back next week.' },
    ],
  })
  const agenda = role('RoleGatherings', {
    variant: 'agenda', eyebrow: 'Coming up', title: 'The season *at a glance.*', lead: 'Each table keeps its own beat on top.', live: true, count: 12, image: '', alt: '',
    empty: 'New dates are on the way. Find a table to hear first.', actionLabel: '', actionHref: '', items: [],
  })
  const bandClose = role('RoleCta', {
    variant: 'band', tone: 'band', eyebrow: 'Your move', title: 'Your people are *closer than you think.*',
    lead: 'Find a table near you, or start one with two friends this week.',
    primaryLabel: 'Find a table', primaryHref: FIND, secondaryLabel: 'Host one', secondaryHref: HOST,
  })

  // ABOUT
  const story = role('RoleStory', {
    variant: 'split', eyebrow: 'Our story', title: 'Built by makers, *for makers.*', lead: 'Small together beats big alone.',
    quote: '', image: ART('lesson'), alt: 'A drawing of someone teaching a short lesson at the table', caption: 'A member teaching a breakout',
    items: [
      { text: '{{story|It started with a simple question: what if the people working on their own in one town kept meeting, on purpose, and helped each other win?}}' },
      { text: 'Not a club with dues. Not a sales room. A crew. People who send each other work, share what they know, and sometimes build something none of them could build alone.' },
    ],
    ...none,
  })
  const question = role('RoleStatement', {
    variant: 'pull', eyebrow: 'What we believe', title: 'Good work is *easier with company.*',
    lead: 'Every local intro keeps the help close to home.', items: [], ...none,
  })
  const hosts = role('RolePeople', {
    variant: 'founder', eyebrow: 'Started by', title: '', lead: '', live: true,
    items: [{ name: 'Your name here', role: 'Host of the first table', bio: 'A few words about who started this, and why. Change them in the editor, or add your team to show them here.', photo: '', href: '' }],
  })
  const numbers = role('RoleStats', {
    variant: 'band', eyebrow: 'By the numbers', title: 'Small rooms, *wide reach.*', lead: '', live: false,
    items: [
      { value: 'Any size', label: 'the room sets it', note: '' },
      { value: '1', label: 'shared ritual: the ask', note: '' },
      { value: '0', label: 'dues, ever', note: '' },
    ],
  })
  const tools = role('RoleBusiness', {
    variant: 'list', eyebrow: 'How it runs', title: 'The tools *behind the table.*', lead: 'Every group, gathering and member page lives in one place.',
    items: [
      { name: 'Groups', body: 'Every table has its members, its chat and its steady beat.' },
      { name: 'Events and RSVPs', body: 'Gatherings, saved spots and reminders, with the time shared by the host.' },
      { name: 'Your own page', body: 'When a member is ready to sell, their page is one tap away.' },
      { name: 'The board', body: 'The town square for asks, offers and notes.' },
    ],
  })
  const mosaic = role('RoleGallery', {
    variant: 'mosaic', eyebrow: 'Inside a table', title: 'Real rooms, *real work.*', lead: '', actionLabel: '', actionHref: '',
    items: [
      { image: ART('circle-table'), alt: 'A drawing of people working around one table', caption: '' },
      { image: ART('venue'), alt: 'A drawing of a room set for a gathering', caption: '' },
      { image: ART('focus'), alt: 'A drawing of someone working with headphones on', caption: '' },
    ],
  })
  const letter = role('RoleLetter', {
    variant: 'card', eyebrow: 'Stay in the loop', title: 'Hear when a table *opens near you.*', lead: 'No noise. Just the one note that matters.',
    form: true, field: 'Email address', primaryLabel: 'Keep me posted', primaryHref: '', note: 'One note when a table opens near you. Leave any time.',
  })

  // FIND A TABLE
  const findAll = role('RoleChapters', {
    variant: 'finder', eyebrow: 'Find a table', title: 'Near you, *or start one.*', lead: '', live: true, actionLabel: 'Start one', actionHref: HOST,
    items: [
      { name: 'Morning table', place: 'Downtown', body: 'Weekday mornings, heads down.', image: '', alt: '', href: FIND },
      { name: 'Library crew', place: 'Northside', body: 'In the community room.', image: '', alt: '', href: FIND },
      { name: 'Makers night', place: 'Old town', body: 'Evenings, laptops and tools.', image: '', alt: '', href: FIND },
    ],
  })
  const where = role('RoleLocations', {
    variant: 'split', eyebrow: 'Where we meet', title: 'In rooms *near you.*', lead: 'Tables meet in homes, shops and public spaces. Each host shares the exact address with people who RSVP.',
    live: true, address: 'Your town', areas: 'The neighbourhoods your tables meet in', image: ART('venue'), alt: 'A drawing of a room set for a gathering',
    primaryLabel: 'Find a table near you', primaryHref: FIND, items: [],
  })
  const ask = role('RoleContact', {
    variant: 'split', eyebrow: 'Questions', title: 'Ask us *anything.*', lead: 'A person reads every note and writes back by email.',
    items: [
      { label: 'Ask your host', value: 'The fastest answer for anything about your table', href: '' },
      { label: 'Hosting questions', value: 'Use the form and a host replies', href: '' },
    ],
    form: true, topics: 'Finding a table\nHosting\nSomething else', primaryLabel: 'Send us a note', primaryHref: '', secondaryLabel: '', secondaryHref: '', note: '',
  })

  // JOIN
  const joinHero = role('RoleHero', {
    variant: 'glow', eyebrow: '{{name|Work together, on purpose}}', title: 'Join us. *It is free.*',
    lead: 'Free coworking for people who make things on their own. Groups meet in homes, shops and public spaces to work side by side, trade help and team up.',
    image: '', alt: '', primaryLabel: 'Find a table', primaryHref: FIND, secondaryLabel: 'Host a coworking day', secondaryHref: HOST,
  })
  const belong = role('RoleMembership', {
    variant: 'table', eyebrow: 'Ways to belong', title: 'Every way in *is free.*', lead: '',
    items: [
      { name: 'Member', price: 'Free', per: '', blurb: 'A table with a steady beat, and the ask every time.', features: 'A table with a steady beat\nThe ask, every gathering', badge: '', featured: false, label: 'Find a table', href: FIND },
      { name: 'Host', price: 'Free', per: '', blurb: 'Start and run a table, with the host kit.', features: 'A table with a steady beat\nThe ask, every gathering\nStart and run a table\nThe host kit', badge: '', featured: true, label: 'Host one', href: HOST },
      { name: 'Venue', price: 'Free', per: '', blurb: 'Open your room, and be on the map.', features: 'A table with a steady beat\nThe ask, every gathering\nStart and run a table\nThe host kit\nYour room on the map', badge: '', featured: false, label: 'Offer a room', href: HOST },
    ],
  })
  const inline = role('RoleLetter', {
    variant: 'inline', eyebrow: '', title: 'Get the note.', lead: 'One note when a table opens near you. Leave any time.',
    form: true, field: 'Email address', primaryLabel: 'Keep me posted', primaryHref: '', note: '',
  })

  // HOST
  const hostHero = role('RoleHero', {
    variant: 'split', eyebrow: 'Host', title: 'Open your door *on a quiet weekday.*',
    lead: 'Cafes, studios, offices and living rooms host tables. You give the room for a day; people bring their work and their asks. Free for everyone.',
    image: ART('venue'), alt: 'A drawing of a room set for a gathering', focus: '',
    primaryLabel: 'Become a host', primaryHref: '~/host#ask', secondaryLabel: 'Get the host kit', secondaryHref: '~/host#kit',
  })
  const why = role('RoleBusiness', {
    variant: 'list', eyebrow: 'Why host', title: 'What *a host gets.*', lead: '',
    items: [
      { name: 'New faces', body: 'People who live and work near you.' },
      { name: 'Your name on the map', body: 'Listed on the find page and your table’s own page.' },
      { name: 'A badge', body: 'A host badge for your site and your window.' },
      { name: 'Your call', body: 'You pick the day, the size and how often.' },
    ],
  })
  const takes = role('RoleSteps', {
    variant: 'grid', eyebrow: 'What it takes', title: 'Four steps, *then you are hosting.*', lead: '',
    items: [
      { title: 'Say yes', body: 'Tell us the room and how many it fits.' },
      { title: 'Pick a day', body: 'Weekly, every other week, or once a season.' },
      { title: 'Get the kit', body: 'The one-page guide, the badge and a ready post.' },
      { title: 'Open the door', body: 'People save a spot; you welcome them in.' },
    ],
  })
  const kit = role('RoleLibrary', {
    variant: 'grid', eyebrow: 'The host kit', title: 'Everything *for your first one.*', lead: '', actionLabel: '', actionHref: '', live: false,
    items: [
      { title: 'One-page guide', kind: 'Guide', excerpt: 'How a table runs, start to finish.', meta: '', image: ART('lesson'), alt: '', href: '' },
      { title: 'Host badge', kind: 'Badge', excerpt: 'For your website and your window.', meta: '', image: ART('circle-table'), alt: '', href: '' },
      { title: 'Ready post', kind: 'Post', excerpt: 'For your map listing and your socials.', meta: '', image: ART('ask-round'), alt: '', href: '' },
      { title: 'Room notes', kind: 'Notes', excerpt: 'Small groups, real tables, good light.', meta: '', image: ART('venue'), alt: '', href: '' },
    ],
  })
  const hostFaq = role('RoleFaq', {
    variant: 'split', eyebrow: 'Host questions', title: 'Before *you say yes.*', lead: '', live: false, primaryLabel: '', primaryHref: '',
    items: [
      { question: 'Does it cost anything?', answer: 'No. Hosting is free, and so is joining.' },
      { question: 'Can I host at home?', answer: 'Yes. Your address stays private until someone saves a spot.' },
      { question: 'How many people come?', answer: 'As many as your room fits. You set the size.' },
      { question: 'Do I have to run anything?', answer: 'No. Every gathering opens with the ask, and people take it from there.' },
    ],
  })
  const hostAsk = role('RoleContact', {
    variant: 'split', eyebrow: 'Become a host', title: 'Tell us *about your room.*', lead: 'Where it is, how many it fits and which day suits you. A person writes back.',
    items: [], form: true, topics: 'A home\nA shop or cafe\nAn office\nA public space', primaryLabel: 'Send us a note', primaryHref: '', secondaryLabel: '', secondaryHref: '', note: '',
  })

  const seo = (title: string, description: string) => ({ title, description })
  return [
    { slug: 'home', label: 'Home', seo: seo('Work together, on purpose', 'Free coworking for people who make things on their own. Find a table near you, or start one.'), blocks: [hero, ticker, how, together, next, table, finder, inside, ready, faq, closing()] },
    { slug: 'ways', label: 'Ways to meet', seo: seo('Ways to meet', 'Coworking days, coffee meetups, mixers, breakouts, build teams and show and tell. Every way in is free.'), blocks: [waysIntro, formats, firstTime, agenda, bandClose] },
    { slug: 'about', label: 'About', seo: seo('About', 'People who make things, meeting on purpose and helping each other out.'), blocks: [story, question, hosts, numbers, tools, mosaic, letter] },
    { slug: 'find', label: 'Find a table', seo: seo('Find a table', 'Find a table near you, or start one.'), blocks: [findAll, where, ask] },
    { slug: 'join', label: 'Join free', seo: seo('Join free', 'Every way in is free: member, host or venue.'), blocks: [joinHero, belong, inline] },
    { slug: 'host', label: 'Host', seo: seo('Host a table', 'Open your door to people who work on their own. The host kit has everything for your first one.'), blocks: [hostHero, why, takes, kit, hostFaq, hostAsk] },
  ]
}

/** Co-Work's one kit for the editor's kit library and the theme page: the six pages of the design, in neutral words. */
export function coworkKit(): SiteKit {
  return {
    id: 'cowork-general', version: 1, theme: 'CoWork', niche: 'general', label: 'Coworking tables',
    description: 'Six pages for a group that works side by side: how it works, ways to meet, find a table, join free and host one.',
    chrome: { tagline: 'Work together, on purpose', cta: { label: 'Find a table', href: '/find' } },
    pages: pages(),
  }
}
