import { layoutDefault } from '@/lib/page-editor/layout'
import { ALLOY_METALS } from '@/lib/theme/alloy'
import type { KitPage, SiteKit } from './types'

// THE ALLOY KIT (`alloy-general`, LIVE-4292): the public Alloy theme's editable starter site, for anyone who makes things by hand
// and sells them (a metal shop, a jeweler, a woodworker, a small workshop). The published Alloy site draws the coded forge pages
// (components/sites/alloy-site.tsx) from the Space's own shop, events, reviews and questions; this kit is the editor's own
// starting doc in the Alloy editor theme, built from the shared role blocks so the owner edits every word and picture, and any
// page the forge pages do not cover still wears Alloy.
//
// NEUTRAL BY DESIGN: no client names, places, products, prices or dates. Every word is a placeholder the owner rewrites, and
// the pictures are Alloy's own sample art (public/sites/alloy/samples: plain metal pieces), never a real maker's photographs.
//
// EVERY DOOR STAYS ON THE SITE: each link is a `~/` address the site mapper resolves to the site's own page.
//
// HOUSE VOICE (docs/marketing/voice-and-language-guide.md): no em dashes, no exclamation marks, no emoji.

type Block = KitPage['blocks'][number]

const ART = (name: string) => `/sites/alloy/samples/${name}.svg`
const A = { bench: ART('workbench'), maker: ART('maker'), ring: ART('piece-ring'), bowl: ART('piece-bowl'), pendant: ART('piece-pendant') } as const

const role = (type: string, props: Record<string, unknown>): Block => ({ type, props: { variant: '', tone: '', ...props } })
/** A section that sits right under the one before it (a page intro). */
const flush = { ...layoutDefault, spaceTop: 'none' }
const none = { primaryLabel: '', primaryHref: '', secondaryLabel: '', secondaryHref: '' }
const SHOP = '~/shop'
const ASK = '~/questions'

const intro = (eyebrow: string, title: string, lead: string) => role('RoleHero', { variant: 'minimal', eyebrow, title, lead, image: '', alt: '', ...none })
const closing = (title = 'Find your piece.', lead = 'Every piece is made by hand, one at a time.') => role('RoleCta', {
  variant: 'band', tone: 'band', eyebrow: 'When you are ready', title, lead,
  primaryLabel: 'Explore the shop', primaryHref: SHOP, secondaryLabel: 'Ask a question', secondaryHref: ASK,
})
const letter = role('RoleLetter', {
  variant: 'card', eyebrow: 'The list', title: 'Hear when something new is ready.', lead: 'A short note when a new piece or batch is ready. Nothing else.',
  form: true, field: 'Email address', primaryLabel: 'Sign me up', primaryHref: '', note: 'Leave any time.',
})

const STEPS = [
  { title: 'Pick a piece', body: 'Browse the shop and add what you want to your list.' },
  { title: 'Claim it', body: 'Pay by card where a piece offers it, or send your claim with any notes.' },
  { title: 'Hear back', body: 'We confirm by email with delivery or pickup.' },
  { title: 'Get it in hand', body: 'Shipped to you, or picked up in person.' },
]
const MADE = [
  { title: 'Cut', body: 'Say how each piece starts: the stock, the size, the first cut.' },
  { title: 'Shape', body: 'Say how it is worked: by hammer, on the wheel, at the bench.' },
  { title: 'Finish', body: 'Say how it is finished, and how you check it before it ships.' },
]
const FAQ = [
  { question: 'How long does an order take?', answer: 'Write how long a piece takes to make and to reach someone, in plain words.' },
  { question: 'Can I order a custom piece?', answer: 'Say whether you take custom work, and how someone starts the conversation.' },
  { question: 'How do I care for it?', answer: 'A line or two on keeping the piece looking its best.' },
  { question: 'What if it does not fit?', answer: 'Say what happens if a piece needs resizing, swapping or sending back.' },
]
const PIECES = [
  { name: 'Piece name', category: 'Category', price: 'Price', detail: 'One line about the piece.', badge: '', image: A.ring, focus: '50% 50%', alt: 'A hammered metal ring', href: '' },
  { name: 'Piece name', category: 'Category', price: 'Price', detail: 'One line about the piece.', badge: '', image: A.bowl, focus: '50% 50%', alt: 'A raised metal bowl', href: '' },
  { name: 'Piece name', category: 'Category', price: 'Price', detail: 'One line about the piece.', badge: '', image: A.pendant, focus: '50% 50%', alt: 'A metal disc pendant on a chain', href: '' },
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
  // HOME
  const hero = role('RoleHero', {
    variant: 'split', tone: 'band', eyebrow: 'What you make · your town', title: 'Say what you make in one line',
    lead: 'Who it is for, and why it lasts. Keep it to two sentences.',
    image: A.bench, alt: 'Metal pieces on a workbench', focus: '50% 50%',
    primaryLabel: 'Explore the shop', primaryHref: SHOP, secondaryLabel: 'How it works', secondaryHref: '~/about',
  })
  const shop = (eyebrow: string, title: string, action: boolean, layout?: typeof flush) => role('RoleShop', {
    variant: 'grid', eyebrow, title, lead: '', actionLabel: action ? 'Every piece' : '', actionHref: action ? SHOP : '', filters: !action, items: PIECES, ...(layout ? { layout } : {}),
  })
  const steps = role('RoleSteps', { variant: 'grid', eyebrow: 'How it works', title: 'From shop to hand', lead: '', items: STEPS })
  const proof = role('RoleProof', {
    variant: 'quote', eyebrow: 'Reviews', title: '', lead: '',
    items: [{ quote: 'A short review from a customer, in their own words.', name: 'A customer', role: '', photo: '', rating: 5 }],
    stats: [],
  })

  // ABOUT
  const story = role('RoleStory', {
    variant: 'split', eyebrow: 'The maker', title: 'Who makes it, and why', lead: '', quote: '', image: A.maker, alt: 'A maker at the bench',
    items: [
      { text: 'A few lines on who you are and how you started making.' },
      { text: 'What you care about in every piece, and what you will not cut corners on.' },
    ],
    ...none,
  })
  const made = role('RoleSteps', { variant: 'grid', eyebrow: 'How it is made', title: 'One pair of hands', lead: '', items: MADE })

  // CONTACT
  const faq = role('RoleFaq', { variant: 'split', eyebrow: 'Questions', title: 'Good to know', lead: '', live: false, items: FAQ })
  const ask = role('RoleContact', {
    variant: 'split', eyebrow: 'Ask a question', title: 'Write to the shop', lead: 'Ask about a piece, a custom order or delivery. A person will answer.',
    items: [], form: true, topics: 'A piece in the shop\nA custom order\nDelivery or pickup\nSomething else', ...none, primaryLabel: 'Send', note: '',
  })

  const seo = (title: string, description: string) => ({ title, description })
  return [
    { slug: 'home', label: 'Shop', seo: seo('Made by hand', 'Small-batch pieces made by hand, one at a time.'), blocks: bands([hero, shop('The shop', 'New at the bench', true), steps, proof, letter, closing()]) },
    { slug: 'shop', label: 'Every piece', seo: seo('The shop', 'Every piece in the shop, made by hand.'), blocks: bands([intro('The shop', 'Every piece', 'Made by hand, one at a time.'), shop('', '', false, flush), letter, closing()]) },
    { slug: 'about', label: 'About', seo: seo('About', 'Who makes the work, and how each piece is made.'), blocks: bands([intro('About', 'Who makes it', 'The hands and the bench behind every piece.'), story, made, closing()]) },
    { slug: 'questions', label: 'Questions', seo: seo('Questions', 'Answers to what people ask, and a way to write to the shop.'), blocks: bands([intro('Questions', 'Ask the shop', 'What people ask before they order, and a way to write.'), faq, ask]) },
  ]
}

export function alloyKit(): SiteKit {
  return {
    id: 'alloy-general', version: 1, theme: 'Alloy', niche: 'general',
    label: 'Maker shop',
    description: 'Four pages for a maker who sells what they make: the shop, how an order works, the maker and questions.',
    accent: ALLOY_METALS[0].accent,
    chrome: { tagline: 'Made by hand', cta: { label: 'Explore the shop', href: '/shop' } },
    pages: pages(),
  }
}
