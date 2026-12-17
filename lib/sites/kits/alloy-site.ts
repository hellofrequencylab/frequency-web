import { layoutDefault } from '@/lib/page-editor/layout'
import { ALLOY_METALS } from '@/lib/theme/alloy'
import type { KitPage, SiteKit } from './types'

// THE ALLOY KIT (`alloy-general`, LIVE-4292, rewritten at the forge for LIVE-4490): the public Alloy theme's editable starter
// site, for anyone who makes things by hand and sells them (candles, blades, books, bowls, bottles, jewelry), with the sales
// pages a maker needs: the shop, a launch, gift cards, services, a program, memberships and a way to give. The published Alloy
// site draws the coded kit pages (components/sites/alloy-site.tsx) from the Space's own shop, events, reviews and questions;
// this kit is the editor's own starting doc in the Alloy editor theme, built from the shared role blocks so the owner edits
// every word and picture. Checkout, tickets and receipts are Frequency's own pages, so the kit never fakes one.
//
// NEUTRAL BY DESIGN: no client names, places, products, prices or dates. Every word is a placeholder the owner rewrites, and
// the pictures are Alloy's own sample art (public/sites/alloy/samples), drawn for the theme and never a real maker's
// photographs.
//
// EVERY DOOR STAYS ON THE SITE: each link is a `~/` address the site mapper resolves to the site's own page.
//
// HOUSE VOICE (docs/marketing/voice-and-language-guide.md): no em dashes, no exclamation marks, no emoji.

type Block = KitPage['blocks'][number]

const ART = (name: string) => `/sites/alloy/samples/${name}.webp`
const A = { workshop: '/sites/alloy/textures/workshop.webp', bench: ART('bench'), candles: ART('candles'), knife: ART('knife'), grimoire: ART('grimoire'), bottle: ART('bottle'), bowl: ART('gilding-ceramic'), silver: ART('engraving-silver'), pour: ART('casting-gold') } as const

const role = (type: string, props: Record<string, unknown>): Block => ({ type, props: { variant: '', tone: '', ...props } })
/** A section that sits right under the one before it (a page intro). */
const flush = { ...layoutDefault, spaceTop: 'none' }
const none = { primaryLabel: '', primaryHref: '', secondaryLabel: '', secondaryHref: '' }
const SHOP = '~/shop'
const ASK = '~/questions'

const intro = (eyebrow: string, title: string, lead: string) => role('RoleHero', { variant: 'minimal', eyebrow, title, lead, image: '', alt: '', ...none })
const closing = (title = 'Find the piece that calls you.', lead = 'Every piece is made by hand, one at a time.', primaryLabel = 'Explore the shop', primaryHref = SHOP) => role('RoleCta', {
  variant: 'band', tone: 'band', eyebrow: '', title, lead, primaryLabel, primaryHref, secondaryLabel: 'Ask a question', secondaryHref: ASK,
})
const letter = role('RoleLetter', {
  variant: 'card', eyebrow: '', title: 'Letters from the workshop', lead: 'A short note when a new batch leaves the bench. Nothing else.',
  form: true, field: 'Email address', primaryLabel: 'Sign me up', primaryHref: '', note: 'Leave any time.',
})
const questions = (title: string, items: { question: string; answer: string }[]) => role('RoleFaq', { variant: 'split', eyebrow: '', title, lead: '', live: false, items })
const steps = (title: string, items: { title: string; body: string }[], lead = '') => role('RoleSteps', { variant: 'grid', eyebrow: '', title, lead, items })
const plan = (name: string, per: string, blurb: string, features: string, label: string, featured = false) => ({ name, price: 'Price', per, blurb, features, badge: '', featured, label, href: ASK })

const STEPS = [
  { title: 'Pick a piece', body: 'Browse the shop and claim what calls to you.' },
  { title: 'Claim it', body: 'Pay by card where a piece offers it, or send your claim with any notes.' },
  { title: 'Hear back', body: 'We confirm by email with delivery or pickup.' },
  { title: 'Hold it', body: 'Shipped to you, or picked up in person.' },
]
const MADE = [
  { title: 'Gather', body: 'Say where the work begins: the wax, the wood, the clay, the hide.' },
  { title: 'Make', body: 'Say how it is worked: the slow part, the part nobody sees.' },
  { title: 'Finish', body: 'Say how it is finished, and how you know it is ready to leave the bench.' },
]
const FAQ = [
  { question: 'How long does an order take?', answer: 'Write how long a piece takes to make and to reach someone, in plain words.' },
  { question: 'Can I order a custom piece?', answer: 'Say whether you take custom work, and how someone starts the conversation.' },
  { question: 'How do I care for it?', answer: 'A line or two on keeping the piece at its best.' },
  { question: 'Do you ship?', answer: 'Say where you ship, what it costs and whether people can pick up in person.' },
]
const piece = (category: string, image: string, alt: string) => ({ name: 'Piece name', category, price: 'Price', detail: 'One line about the piece.', badge: '', image, focus: '50% 50%', alt, href: '' })
const PIECES = [
  piece('Candles', A.candles, 'Three lit pillar candles on an iron plate'),
  piece('Blades', A.knife, 'A hand-forged knife with a wooden handle'),
  piece('Books', A.grimoire, 'A tooled leather book'),
  piece('Vessels', A.bottle, 'A round glass bottle glowing in candlelight'),
  piece('Vessels', A.bowl, 'Hands mending a bowl with gold'),
  piece('Jewelry', A.silver, 'Hands engraving a silver crescent'),
]

/** Plain sections alternate the ground and the sunken surface, so a page reads as bands; a band or full hero breaks the rhythm. */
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

function pages(): KitPage[] {
  const shop = (title: string, count: number, action: boolean, layout?: typeof flush) => role('RoleShop', {
    variant: 'grid', eyebrow: '', title, lead: '', actionLabel: action ? 'Every piece' : '', actionHref: action ? SHOP : '', filters: !action, items: PIECES.slice(0, count), ...(layout ? { layout } : {}),
  })
  const split = (title: string, lead: string, image: string, alt: string, primaryLabel: string, primaryHref: string, secondaryLabel = '', secondaryHref = '') => role('RoleHero', {
    variant: 'split', eyebrow: '', title, lead, image, alt, focus: '50% 50%', primaryLabel, primaryHref, secondaryLabel, secondaryHref,
  })
  const tiers = (title: string, lead: string, items: ReturnType<typeof plan>[], variant = 'tiers') => role('RoleMembership', { variant, eyebrow: '', title, lead, items })
  const proof = role('RoleProof', {
    variant: 'quote', eyebrow: '', title: '', lead: '',
    items: [{ quote: 'A short review from a customer, in their own words.', name: 'A customer', role: '', photo: '', rating: 5 }], stats: [],
  })

  // HOME
  const hero = role('RoleHero', {
    variant: 'full', tone: 'band', eyebrow: '', title: 'Say what you make in one line', lead: 'Who it is for, and how it is made. Keep it to two sentences.',
    image: A.workshop, alt: 'A candlelit workshop at night, with a copper still on the bench', focus: '50% 50%', primaryLabel: 'Explore the shop', primaryHref: SHOP, secondaryLabel: 'How it is made', secondaryHref: '~/about',
  })

  // ABOUT
  const story = role('RoleStory', {
    variant: 'split', eyebrow: '', title: 'Who makes it, and why', lead: '', quote: '', image: A.bench, alt: 'Candles, a leather book, a bottle and a knife on a wooden bench',
    items: [{ text: 'A few lines on who you are and how the work found you.' }, { text: 'What you care about in every piece, and what you will never rush.' }], ...none,
  })
  const gallery = role('RoleGallery', {
    variant: 'mosaic', eyebrow: '', title: 'From the workshop', lead: '', actionLabel: '', actionHref: '',
    items: [{ image: A.pour, alt: 'Molten gold pouring into a stone mold', caption: '' }, { image: A.silver, alt: 'Hands engraving a silver crescent', caption: '' }, { image: A.bowl, alt: 'Hands mending a bowl with gold', caption: '' }],
  })

  // SALES PAGES
  const services = role('RoleOfferings', {
    variant: 'menu', eyebrow: '', title: '', lead: '', actionLabel: '', actionHref: '', live: false, layout: flush,
    items: [
      { title: 'A custom piece', body: 'Say how a custom order starts, and what you need to know first.', price: 'Price', meta: 'Length', href: '~/book', label: 'Book', group: 'One to one', image: '' },
      { title: 'A lesson at the bench', body: 'Say what someone makes, and what they take home.', price: 'Price', meta: 'Length', href: '~/book', label: 'Book', group: 'One to one', image: '' },
      { title: 'A workshop for your group', body: 'Say how many people, where it happens and what is included.', price: 'Price', meta: 'Length', href: ASK, label: 'Ask', group: 'Groups', image: '' },
    ],
  })

  // QUESTIONS
  const ask = role('RoleContact', {
    variant: 'split', eyebrow: '', title: 'Write to the workshop', lead: 'Ask about a piece, a class or a custom order. A person will answer.',
    items: [], form: true, topics: 'A piece in the shop\nA custom order\nA class or a workshop\nSomething else', ...none, primaryLabel: 'Send', note: '',
  })

  const seo = (title: string, description: string) => ({ title, description })
  return [
    { slug: 'home', label: 'Home', seo: seo('Made by hand', 'Handcrafted pieces, made one at a time.'), blocks: bands([hero, shop('New from the bench', 3, true), steps('From the bench to your hands', STEPS), proof, letter, closing()]) },
    { slug: 'shop', label: 'Shop', seo: seo('The shop', 'Every piece in the shop, made by hand.'), blocks: bands([intro('', 'The shop', 'Made by hand, one at a time.'), shop('', 6, false, flush), letter, closing()]) },
    { slug: 'launch', label: 'New batch', seo: seo('The next batch', 'What is coming off the bench next, and how to hear first.'), blocks: bands([
      split('The next batch', 'Say what is coming and when it opens. One picture does most of the work.', A.candles, 'Three lit pillar candles on an iron plate', 'Get on the list', '~/join', 'See the shop', SHOP),
      steps('How a batch opens', [{ title: 'The list hears first', body: 'Say how early the list gets in.' }, { title: 'The shop opens', body: 'Say the day and the hour, once you know them.' }, { title: 'When it is gone', body: 'Say whether the batch comes back.' }]),
      shop('In this batch', 3, true), letter, questions('Before it opens', FAQ.slice(0, 2)),
    ]) },
    { slug: 'gift-cards', label: 'Gift cards', seo: seo('Gift cards', 'Give someone the choosing.'), blocks: bands([
      split('Give them the choosing', 'Say how a gift card reaches someone, and what it can be spent on.', A.grimoire, 'A tooled leather book', 'Ask for a gift card', ASK),
      tiers('Pick an amount', 'Or ask for another. Any amount works.', [plan('A small piece', 'gift card', 'Enough for a candle.', 'Sent by email\nGood on anything in the shop', 'Ask for this one'), plan('A good piece', 'gift card', 'Enough for something they will keep.', 'Sent by email\nGood on anything in the shop', 'Ask for this one', true), plan('A custom piece', 'gift card', 'Enough to start something custom.', 'Sent by email\nA call to talk it through', 'Ask for this one')]),
      questions('Good to know', [{ question: 'Does it run out?', answer: 'Say whether a gift card has an end date.' }, { question: 'Can I add a note?', answer: 'Say how the giver adds a few words.' }]), closing(),
    ]) },
    { slug: 'services', label: 'Services', seo: seo('Services', 'Custom pieces, lessons and workshops.'), blocks: bands([intro('', 'Work with us', 'Custom pieces, lessons at the bench and workshops for your group.'), services, steps('How a custom piece happens', [{ title: 'Tell us', body: 'What it is for, and when you need it.' }, { title: 'We draw it', body: 'You see it before we make it.' }, { title: 'We make it', body: 'Say how long it takes, start to finish.' }]), proof, closing('Have something in mind?', 'Tell us about it. A person will answer.', 'Start a custom piece', ASK)]) },
    { slug: 'program', label: 'Program', seo: seo('Learn the craft', 'A course at the bench, start to finish.'), blocks: bands([
      split('Learn the craft', 'Say what someone can make by the end, and how long it takes.', A.pour, 'Molten gold pouring into a stone mold', 'Ask for a place', ASK),
      steps('Week by week', [{ title: 'The first weeks', body: 'The tools, the materials and the first small piece.' }, { title: 'The middle', body: 'A piece of your own, with help at your elbow.' }, { title: 'The last week', body: 'Finish it, mark it and take it home.' }]),
      tiers('What it costs', 'Everything you need at the bench is included.', [plan('The course', 'per person', 'Say how many places there are.', 'Every session\nTools and materials\nThe pieces you make', 'Ask for a place', true)], 'spotlight'),
      questions('Before you sign up', [{ question: 'Do I need experience?', answer: 'Say who it suits.' }, { question: 'What if I miss a week?', answer: 'Say how someone catches up.' }]), letter,
    ]) },
    { slug: 'membership', label: 'Membership', seo: seo('Membership', 'Ways to belong to the workshop.'), blocks: bands([
      intro('', 'Membership', 'For the people who keep coming back.'),
      tiers('Ways to belong', '', [plan('Friend', '/ month', 'Hear first.', 'First pick of every batch\nOpen workshop days', 'Join'), plan('Apprentice', '/ month', 'Come and learn.', 'Everything in Friend\nA bench night every month', 'Join', true), plan('Patron', '/ month', 'Keep the fire lit.', 'Everything in Apprentice\nOne piece made for you each year', 'Join')]),
      questions('Good to know', [{ question: 'Can I stop any time?', answer: 'Say how someone cancels.' }, { question: 'When do I hear about a new batch?', answer: 'Say how early members get in.' }]), closing(),
    ]) },
    { slug: 'give', label: 'Give', seo: seo('Give', 'Help keep the workshop open.'), blocks: bands([
      split('Keep the fire lit', 'Say what a gift pays for, in one plain line.', A.bench, 'Candles, a leather book, a bottle and a knife on a wooden bench', 'Ask how to give', ASK),
      steps('What it pays for', [{ title: 'A place at the bench', body: 'For someone who could not pay for it.' }, { title: 'Tools that last', body: 'Say what you are saving for.' }, { title: 'An open door', body: 'Say what stays free because people give.' }]),
      closing('Every bit keeps it going.', 'Give once, or a little each month.', 'Ask how to give', ASK),
    ]) },
    { slug: 'about', label: 'About', seo: seo('About', 'Who makes it, and how each piece is made.'), blocks: bands([intro('', 'The workshop', 'The hands behind every piece.'), story, steps('How it is made', MADE), gallery, closing()]) },
    { slug: 'questions', label: 'Questions', seo: seo('Questions', 'Answers to what people ask, and a way to write to us.'), blocks: bands([intro('', 'Questions', 'What people ask before they order, and a way to write.'), questions('Good to know', FAQ), ask]) },
  ]
}

export function alloyKit(): SiteKit {
  return {
    id: 'alloy-general', version: 2, theme: 'Alloy', niche: 'general',
    label: 'Maker shop',
    description: 'Ten pages for a maker who sells what they make: the shop, a launch, gift cards, services, a program, membership, giving, the workshop and questions.',
    accent: ALLOY_METALS[0].accent,
    chrome: { tagline: 'Slow craft. Old magic.', cta: { label: 'Explore the shop', href: '/shop' } },
    pages: pages(),
  }
}
