import { layoutDefault } from '@/lib/page-editor/layout'
import { ALLOY_METALS } from '@/lib/theme/alloy'
import type { KitPage, SiteKit } from './types'

// THE ALLOY KIT (`alloy-general`, LIVE-4292, the alchemist's study since LIVE-4436): the public Alloy theme's editable starter
// site, for anyone whose work is a slow transformation they also sell from (an alchemist's study, a ritual or candle maker, an
// apothecary, a small practice that holds circles). The published Alloy site draws the coded kit pages
// (components/sites/alloy-site.tsx) from the Space's own shop, events, reviews and questions; this kit is the editor's own
// starting doc in the Alloy editor theme, built from the shared role blocks so the owner edits every word and picture, and any
// page the kit pages do not cover still wears Alloy.
//
// NEUTRAL BY DESIGN: no client names, places, products, prices or dates. Every word is a placeholder the owner rewrites, and
// the pictures are Alloy's own sample art (public/sites/alloy/samples: plain line drawings of vessels and glyphs), never a real maker's
// photographs.
//
// EVERY DOOR STAYS ON THE SITE: each link is a `~/` address the site mapper resolves to the site's own page.
//
// HOUSE VOICE (docs/marketing/voice-and-language-guide.md): no em dashes, no exclamation marks, no emoji.

type Block = KitPage['blocks'][number]

const ART = (name: string) => `/sites/alloy/samples/${name}.svg`
const A = { study: ART('athanor'), adept: ART('adept'), candle: ART('sol-candle'), bowl: ART('luna-bowl'), seal: ART('seal-ring') } as const

const role = (type: string, props: Record<string, unknown>): Block => ({ type, props: { variant: '', tone: '', ...props } })
/** A section that sits right under the one before it (a page intro). */
const flush = { ...layoutDefault, spaceTop: 'none' }
const none = { primaryLabel: '', primaryHref: '', secondaryLabel: '', secondaryHref: '' }
const SHOP = '~/shop'
const ASK = '~/questions'

const intro = (eyebrow: string, title: string, lead: string) => role('RoleHero', { variant: 'minimal', eyebrow, title, lead, image: '', alt: '', ...none })
const closing = (title = 'Begin the work.', lead = 'Every piece is made by hand, in small batches.') => role('RoleCta', {
  variant: 'band', tone: 'band', eyebrow: 'When you are ready', title, lead,
  primaryLabel: 'Explore the shop', primaryHref: SHOP, secondaryLabel: 'Ask a question', secondaryHref: ASK,
})
const letter = role('RoleLetter', {
  variant: 'card', eyebrow: 'The list', title: 'Hear when something new is ready.', lead: 'A short note when a new batch is ready or a circle opens. Nothing else.',
  form: true, field: 'Email address', primaryLabel: 'Sign me up', primaryHref: '', note: 'Leave any time.',
})

const STEPS = [
  { title: 'Pick a piece', body: 'Browse the shop and add what you want to your list.' },
  { title: 'Claim it', body: 'Pay by card where a piece offers it, or send your claim with any notes.' },
  { title: 'Hear back', body: 'We confirm by email with delivery or pickup.' },
  { title: 'Get it in hand', body: 'Shipped to you, or picked up in person.' },
]
const MADE = [
  { title: 'Gather', body: 'Say where the work begins: what you gather, and when.' },
  { title: 'Transform', body: 'Say how it is worked: the slow part, the part that takes its time.' },
  { title: 'Seal', body: 'Say how it is finished, and how you check it before it leaves the study.' },
]
const FAQ = [
  { question: 'How long does an order take?', answer: 'Write how long a piece takes to make and to reach someone, in plain words.' },
  { question: 'Can I order a custom piece?', answer: 'Say whether you take custom work, and how someone starts the conversation.' },
  { question: 'How do I care for it?', answer: 'A line or two on keeping the piece at its best.' },
  { question: 'How do the circles work?', answer: 'Say when you meet, who it is for and how someone joins.' },
]
const PIECES = [
  { name: 'Piece name', category: 'Category', price: 'Price', detail: 'One line about the piece.', badge: '', image: A.candle, focus: '50% 50%', alt: 'A line drawing of a candle marked with the sun glyph', href: '' },
  { name: 'Piece name', category: 'Category', price: 'Price', detail: 'One line about the piece.', badge: '', image: A.bowl, focus: '50% 50%', alt: 'A line drawing of a bowl marked with the moon glyph', href: '' },
  { name: 'Piece name', category: 'Category', price: 'Price', detail: 'One line about the piece.', badge: '', image: A.seal, focus: '50% 50%', alt: 'A line drawing of a seal ring marked with the mercury glyph', href: '' },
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
    variant: 'split', tone: 'band', eyebrow: 'Your practice · your town', title: 'Say what your work is in one line',
    lead: 'Who it is for, and what it changes. Keep it to two sentences.',
    image: A.study, alt: 'A line drawing of an alchemist\'s furnace and flask', focus: '50% 50%',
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
    variant: 'split', eyebrow: 'The study', title: 'Who does the work, and why', lead: '', quote: '', image: A.adept, alt: 'A line drawing of a hooded figure',
    items: [
      { text: 'A few lines on who you are and how the work found you.' },
      { text: 'What you care about in every piece, and what you will never rush.' },
    ],
    ...none,
  })
  const made = role('RoleSteps', { variant: 'grid', eyebrow: 'How it is made', title: 'The slow work', lead: '', items: MADE })

  // CONTACT
  const faq = role('RoleFaq', { variant: 'split', eyebrow: 'Questions', title: 'Good to know', lead: '', live: false, items: FAQ })
  const ask = role('RoleContact', {
    variant: 'split', eyebrow: 'Ask a question', title: 'Write to the study', lead: 'Ask about a piece, a circle or a custom order. A person will answer.',
    items: [], form: true, topics: 'A piece in the shop\nA circle or a session\nA custom order\nSomething else', ...none, primaryLabel: 'Send', note: '',
  })

  const seo = (title: string, description: string) => ({ title, description })
  return [
    { slug: 'home', label: 'Shop', seo: seo('Made by hand', 'Small-batch pieces made by hand, and circles for the slow work.'), blocks: bands([hero, shop('The shop', 'New from the study', true), steps, proof, letter, closing()]) },
    { slug: 'shop', label: 'Every piece', seo: seo('The shop', 'Every piece in the shop, made by hand.'), blocks: bands([intro('The shop', 'Every piece', 'Made by hand, one at a time.'), shop('', '', false, flush), letter, closing()]) },
    { slug: 'about', label: 'About', seo: seo('About', 'Who does the work, and how each piece is made.'), blocks: bands([intro('About', 'The study', 'The hands and the practice behind every piece.'), story, made, closing()]) },
    { slug: 'questions', label: 'Questions', seo: seo('Questions', 'Answers to what people ask, and a way to write to the study.'), blocks: bands([intro('Questions', 'Ask the study', 'What people ask before they order, and a way to write.'), faq, ask]) },
  ]
}

export function alloyKit(): SiteKit {
  return {
    id: 'alloy-general', version: 1, theme: 'Alloy', niche: 'general',
    label: 'Alchemist study',
    description: 'Four pages for a practice that makes by hand and holds circles: the shop, how an order works, the study and questions.',
    accent: ALLOY_METALS[0].accent,
    chrome: { tagline: 'Made by hand', cta: { label: 'Explore the shop', href: '/shop' } },
    pages: pages(),
  }
}
