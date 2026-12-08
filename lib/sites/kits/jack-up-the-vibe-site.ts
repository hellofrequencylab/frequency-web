import { layoutDefault } from '@/lib/page-editor/layout'
import { JUV_ACCENTS, JUV_SCOPE_LINE } from '@/lib/theme/jack-up-the-vibe'
import type { KitPage, SiteKit } from './types'

// THE JACK UP THE VIBE SITE (`jack-up-the-vibe-site`, LIVE-3164): the four pages of the Claude Design handoff "Jack Up the Vibe Design
// System" (ui_kits/website: index, about, frozen-water, contact; owner 2026-12-08), page by page, in Jack's own words (data.js, which
// quotes guidelines/source-website-portfolio.txt). PRIVATE like its theme: no index lists it, so only Jack's Space is ever given it, by id.
//
// Every page is built from the shared role blocks, so the owner edits every word and photo in the editor. The design's parts map to them:
//   · Hero with the emblem and the facts row: the split hero (the skin sets it on the earth band with ripples round the emblem);
//   · the trio and the byline: card offerings without photos, then a centred story with a round portrait;
//   · SessionCard: the fuller offering card (who it is for, the points, the note, In person or Remote, a dashed sample tag, Book);
//   · How it works on the night band: ruled steps, then a one-photo gallery of the forks, flush under it;
//   · PageIntro: the minimal hero; Figure with caption: the split story's caption; Note: the story's ruled note;
//   · BookingPicker: the booking block with the Space's own openings, its sessions written out for the editor;
//   · the message form: the contact block's form, sent through the Space's lead door.
// The scope line closes every page in the footer (the skin's default note), and again in the trio on About and in the FAQ.
//
// HOUSE VOICE (docs/marketing/voice-and-language-guide.md): no em dashes, no exclamation marks, no emoji. The design's rule: no medical
// claims, sample values marked, "Contact for price" until Jack sets prices.

type Block = KitPage['blocks'][number]

const PHOTO = (name: string) => `/sites/jack-up-the-vibe/photos/${name}.webp`
const EMBLEM = '/sites/jack-up-the-vibe/logo/emblem.webp'
const role = (type: string, props: Record<string, unknown>): Block => ({ type, props: { variant: '', tone: '', ...props } })
/** A section that sits right under the one before it (a page intro, or a photo that belongs to the section above). */
const flush = { ...layoutDefault, spaceTop: 'none' }
const none = { primaryLabel: '', primaryHref: '', secondaryLabel: '', secondaryHref: '' }

/** The three ways in (data.js services), in the design's order. */
const SESSIONS = [
  {
    kicker: 'When your body feels tight and tired', title: 'Integrated massage and bodywork', badge: 'Start here', image: '',
    body: '', points: 'Hands-on massage, at a pace that suits you\nTuning forks, craniosacral and lymphatic techniques where they help\nThe aim is comfort, relaxation and a sense of ease',
    noteLabel: '', note: '', meta: 'In person', service: 'Integrated massage and bodywork',
  },
  {
    kicker: 'When you are carrying something heavy', title: 'Biofield Tuning', badge: '', image: PHOTO('tuning-forks-in-canvas-roll'),
    body: '', points: 'Sound-based, using tuning forks\nExplores patterns of tension and emotional experience\nYou notice your own responses; nobody tells you what to feel',
    noteLabel: '', note: '', meta: 'In person', service: 'Biofield Tuning',
  },
  {
    kicker: 'When you cannot settle, or cannot get here', title: 'Remote sessions', badge: '', image: '',
    body: '', points: 'You stay somewhere comfortable\nI work at my table while you rest\nDraws on craniosacral and lymphatic approaches',
    noteLabel: 'Worth knowing', note: 'These are not equivalent to hands-on clinical treatments; their mechanisms and effectiveness have not been established.',
    meta: 'Remote', service: 'Remote sessions',
  },
]

const FAQ = [
  ['Is this a medical treatment?', JUV_SCOPE_LINE],
  ['What is Biofield Tuning?', 'Sound-based sessions using tuning forks. I explore patterns of tension and emotional experience through this complementary modality.'],
  ['Do I need to believe in it?', 'Receptivity does not necessarily require belief in the modality.'],
  ['Will I feel something?', 'Clients have described feeling lighter, clearer, calmer or more grounded, and some have reported improved sleep or reduced tension. These are individual accounts, not guaranteed outcomes. Some sessions produce little noticeable change.'],
  ['Can I change my mind during a session?', 'Consent is essential and may be withdrawn at any time.'],
  ['How do remote sessions work?', 'Clients can participate from a comfortable location while I conduct my energy-work practice at my table. These are not equivalent to hands-on clinical treatments; their mechanisms and effectiveness have not been established.'],
]

/** The closing call every page ends on (chrome.jsx ClosingCall). */
const closing = (title = 'Ready when *you are.*', tone = '') => role('RoleCta', {
  variant: 'split', tone, eyebrow: '', title, lead: 'Pick a session and a time. That is the whole first step.',
  primaryLabel: 'Book a session', primaryHref: '~/book', secondaryLabel: 'Ask a question', secondaryHref: '~/ask',
})

function pages(): KitPage[] {
  // HOME
  const hero = role('RoleHero', {
    variant: 'split', eyebrow: 'Biofield Tuning with Energy Massage', title: 'When something isn’t *quite right.*',
    lead: 'You feel tense, weighed down or unable to settle, and you cannot always say why. I offer a quiet space to relax, explore and reconnect with yourself.',
    image: EMBLEM, alt: 'The Jack Up the Vibe emblem: a yellow tuning fork over blue and green rings', focus: '',
    primaryLabel: 'Book a session', primaryHref: '~/book', secondaryLabel: 'About Jack', secondaryHref: '~/about',
    facts: [{ value: '31 years', label: 'in the fire service' }, { value: 'Certified', label: 'massage therapist' }],
  })
  const forYou = role('RoleOfferings', {
    variant: 'cards', eyebrow: 'Who it is for', title: 'Does this *sound like you?*', lead: '', actionLabel: '', actionHref: '', live: false,
    items: [
      ['Your body feels tight', 'Shoulders up, jaw set, sleep that does not rest you. Massage works with the body, and the aim is comfort and a sense of ease.'],
      ['You are carrying something', 'Grief, worry, or a weight you cannot name. Sound-based sessions give you room to notice it without having to explain it.'],
      ['You cannot settle', 'Your mind keeps running. My work offers a space to relax, explore and reconnect with yourself.'],
    ].map(([title, body]) => ({ title, body, price: '', href: '', image: '' })),
  })
  const byline = role('RoleStory', {
    variant: 'center', eyebrow: '', title: '', lead: '', layout: flush, portrait: PHOTO('jack-portrait-round'),
    items: [{ text: 'I know that feeling. After the loss of my eldest daughter, I went looking for a way to settle, and found meditation, then tuning forks and energy work.' }],
    quote: '', image: '', alt: '', primaryLabel: 'Read my story', primaryHref: '~/about', secondaryLabel: '', secondaryHref: '',
  })
  const ways = role('RoleOfferings', {
    variant: 'cards', tone: 'surface', eyebrow: 'Ways in', title: 'Three ways *to begin.*',
    lead: 'Start with what you are feeling. Each session is one-to-one.', actionLabel: '', actionHref: '', live: false,
    items: SESSIONS.map((s) => ({
      kicker: s.kicker, title: s.title, badge: s.badge, image: s.image, alt: s.image ? 'Tuning forks in a canvas roll' : '', body: s.body,
      points: s.points, noteLabel: s.noteLabel, note: s.note, meta: s.meta, sample: 'Set a length', price: 'Contact for price', label: 'Book', href: '~/book',
    })),
  })
  const how = role('RoleSteps', {
    variant: 'strip', tone: 'band', eyebrow: 'How it works', title: 'What your first session *is like.*',
    lead: 'Nothing is done to you. I open the door; you walk through.',
    items: [
      'You book a time. A name and an email is all it takes.',
      'We start with you. Your comfort and your consent come first, and you can change your mind at any time.',
      'You rest. I work with sound and touch, only where it suits you.',
      'You notice what you notice. I will not tell you what you should feel.',
      'You decide what comes next.',
    ].map((body) => ({ title: '', body })),
  })
  const forks = role('RoleGallery', {
    variant: 'grid', tone: 'band', eyebrow: '', title: '', lead: '', actionLabel: '', actionHref: '', layout: flush,
    items: [{ image: PHOTO('tuning-forks-in-canvas-roll-wide'), alt: 'Tuning forks laid out in a canvas roll on the massage table', focus: '', caption: '' }],
  })
  const proof = role('RoleStory', {
    variant: 'center', eyebrow: 'Proof', title: 'What people *tell me.*', lead: '',
    items: [{ text: 'Clients have described feeling lighter, clearer, calmer or more grounded, and some have reported improved sleep or reduced tension. These are individual accounts, not guaranteed outcomes. Some sessions produce little noticeable change.' }],
    quote: '', image: '', alt: '', ...none,
  })
  const faq = role('RoleFaq', {
    variant: 'split', tone: 'surface', eyebrow: 'Questions', title: 'Before *you book.*', lead: 'Something else on your mind? Ask me.', live: false,
    primaryLabel: 'Ask me', primaryHref: '~/ask',
    items: FAQ.map(([question, answer]) => ({ question, answer })),
  })

  // ABOUT JACK
  const aboutIntro = role('RoleHero', {
    variant: 'minimal', eyebrow: 'About Jack', title: 'I spent 31 years running toward emergencies. *Now I slow things down.*',
    lead: 'I am Jack Glassford, a retired firefighter and a certified massage therapist. If you are tense, weighed down or unable to settle, I would like to help you find some ease.',
    image: '', alt: '', ...none,
  })
  const story = role('RoleStory', {
    variant: 'split', eyebrow: 'The story', title: 'How I *got here.*', lead: '',
    items: [
      { text: 'After the loss of my eldest daughter, a deeply personal experience led me toward meditation and eventually tuning forks and energy work. My years in emergency service taught me to observe carefully, listen and respect the individual.' },
      { text: 'My approach today is different from emergency rescue. I do not need to rescue someone. I can offer an opportunity, create conditions for relaxation and allow the individual to decide what comes next.' },
      { text: 'Massage works with the body. Energy work explores what may lie beyond the physical. I bring these approaches together, using sound and touch where appropriate, with respect for your comfort and consent.' },
    ],
    quote: '', image: PHOTO('jack-at-his-table-with-forks'), alt: 'Jack Glassford standing at his massage table with a roll of tuning forks', focus: '50% 30%',
    caption: 'Jack at his table, with the forks he works with.', ...none,
  })
  const words = role('RoleStatement', {
    variant: 'band', tone: 'band', eyebrow: 'In his words', title: 'I open the door; *you walk through.*', lead: 'Jack Glassford, practitioner', ...none, items: [],
  })
  const holdTo = role('RoleOfferings', {
    variant: 'cards', eyebrow: 'What you can count on', title: 'Three things *I hold to.*', lead: '', actionLabel: '', actionHref: '', live: false,
    items: [
      ['Consent first', 'Consent is essential and may be withdrawn at any time.'],
      ['No promises', 'I approach this work with humility and curiosity, without promising the same outcome to everyone.'],
      ['Alongside your care', JUV_SCOPE_LINE],
    ].map(([title, body]) => ({ title, body, price: '', href: '', image: '' })),
  })
  const meet = role('RolePeople', {
    variant: 'founder', tone: 'surface', eyebrow: 'Who you will meet', title: '', lead: '', live: false,
    items: [{ name: 'Jack Glassford', role: 'Practitioner · 31 years in the fire service · Certified massage therapist', bio: 'I bring massage, sound and energy work together, with respect for your comfort and consent.', photo: PHOTO('jack-portrait'), href: '' }],
  })

  // FROZEN WATER
  const waterIntro = role('RoleHero', {
    variant: 'minimal', eyebrow: 'Frozen Water', title: 'An experiment I am *still exploring.*',
    lead: 'The frozen-water dish work is an exploratory visual documentation project. The question is whether repeatable differences can be observed between control samples and samples associated with a session.',
    image: '', alt: '', ...none,
  })
  const procedure = role('RoleStory', {
    variant: 'split', eyebrow: 'Working procedure', title: 'How the samples *are made.*', lead: '',
    items: [
      { text: 'Experimental apparatus: four amber bottles and a twelve-compartment coordinate-labeled box.' },
      { text: 'Two control samples and two session-associated samples (before and after) are compared after freezing. In remote trials, a participant may imagine holding a sample bottle. The practitioner has also explored identifying samples using copper dowsing rods.' },
    ],
    quote: '', image: PHOTO('frozen-water-apparatus'), alt: 'Four amber bottles and a twelve-compartment wooden box on a table', focus: '',
    caption: 'The apparatus: four amber bottles and a twelve-compartment coordinate-labeled box.', ...none,
  })
  const method = role('RoleSteps', {
    variant: 'strip', eyebrow: '', title: '', lead: '', layout: flush,
    items: [
      { title: '', body: 'Document water source, volume, container, orientation, freezer position, temperature, timing and photography.' },
      { title: '', body: 'Randomize and blind sample identities and image scoring where possible.' },
    ],
  })
  const dowsing = role('RoleStory', {
    variant: 'center', eyebrow: '', title: '', lead: '', layout: flush, items: [], quote: '', image: '', alt: '',
    noteLabel: 'Exploratory', note: 'Dowsing is not a validated identification method.', noteTone: 'exploratory', ...none,
  })
  const dishes = role('RoleGallery', {
    variant: 'grid', tone: 'surface', eyebrow: 'Photographic example', title: 'Four dishes, *side by side.*', lead: '', actionLabel: '', actionHref: '',
    items: [
      ['frozen-water-control-1', 'Control 1', 'Frozen water in a glass dish, control sample 1'],
      ['frozen-water-control-2', 'Control 2', 'Frozen water in a glass dish, control sample 2'],
      ['frozen-water-before-session', 'Before session', 'Frozen water in a glass dish, before session'],
      ['frozen-water-after-session', 'After session', 'Frozen water in a glass dish, after session'],
    ].map(([photo, caption, alt]) => ({ image: PHOTO(photo), alt, focus: '', caption })),
  })
  const reading = role('RoleStory', {
    variant: 'center', tone: 'surface', eyebrow: '', title: '', lead: '', layout: flush, quote: '', image: '', alt: '',
    items: [{ text: 'Both controls show radiating structures with lower focal points. The before image shows a higher, right-of-center focal point and intersecting growth patterns. The after image shows a lower focal point and a radiating pattern visually more similar to the controls.' }],
    noteLabel: 'Descriptive only', noteTone: 'exploratory',
    note: 'These are descriptive observations of the photographs as oriented, not evidence of a change in health or a demonstrated effect of remote intention. Freezing conditions and imaging can influence appearance.', ...none,
  })
  const next = role('RoleStory', {
    variant: 'center', eyebrow: 'Next step', title: 'What comes *next.*', lead: '', quote: '', image: '', alt: '',
    items: [{ text: 'A useful next step is to define scoring criteria in advance and compare blinded ratings.' }], ...none,
  })

  // CONTACT
  const askIntro = role('RoleHero', {
    variant: 'minimal', eyebrow: 'Contact', title: 'Book a time, or *just ask.*',
    lead: 'Two ways to reach me. Both take a name and an email, nothing more.', image: '', alt: '', ...none,
  })
  const times = role('RoleBooking', {
    variant: 'board', eyebrow: 'Book', title: 'Pick a session and *a time.*', live: true, actionLabel: 'See every time', actionHref: '~/book',
    lead: 'You get a reminder the day before, and you can move or cancel from your confirmation email.',
    items: SESSIONS.map((s) => ({ day: s.meta, time: 'Contact for price', title: s.service, note: s.kicker, href: '~/book' })),
  })
  const message = role('RoleContact', {
    variant: 'split', tone: 'surface', eyebrow: 'Message', title: 'Not sure yet? *Ask me.*', lead: 'What would you like to ask? A name and an email is all it takes.',
    items: [], form: true, topics: '', primaryLabel: 'Send message', primaryHref: '', secondaryLabel: '', secondaryHref: '', note: '',
  })

  const seo = (title: string, description: string) => ({ title, description })
  return [
    { slug: 'home', label: 'Home', seo: seo('Jack Up the Vibe · Biofield Tuning with Energy Massage', 'A quiet space to relax, explore and reconnect with yourself. Massage, Biofield Tuning and remote sessions with Jack Glassford.'), blocks: [hero, forYou, byline, ways, how, forks, proof, faq, closing('I open the door; *you walk through.*')] },
    { slug: 'about', label: 'About Jack', seo: seo('About Jack', 'A retired firefighter and certified massage therapist, bringing massage, sound and energy work together with respect for your comfort and consent.'), blocks: [aboutIntro, story, words, holdTo, meet, closing()] },
    { slug: 'frozen-water', label: 'Frozen Water', seo: seo('Frozen Water', 'An exploratory visual documentation project: control samples and session samples, photographed side by side.'), blocks: [waterIntro, procedure, method, dowsing, dishes, reading, next, closing(undefined, 'surface')] },
    { slug: 'ask', label: 'Contact', seo: seo('Contact', 'Book a time, or just ask. Both take a name and an email, nothing more.'), blocks: [askIntro, times, message] },
  ]
}

export function jackUpTheVibeSiteKit(): SiteKit {
  return {
    id: 'jack-up-the-vibe-site', version: 1, theme: 'JackUpTheVibe', niche: 'general', label: 'Jack Up the Vibe · the designed site',
    description: 'The four pages designed for Jack: Home with the three ways in, About Jack, Frozen Water and Contact with booking and a message form.',
    accent: JUV_ACCENTS.fork.day.accent,
    chrome: { tagline: 'Biofield Tuning with Energy Massage', cta: { label: 'Book', href: '/spaces/jack-up-the-vibe/book' } },
    pages: pages(),
  }
}
