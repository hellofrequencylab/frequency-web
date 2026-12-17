import { layoutDefault } from '@/lib/page-editor/layout'
import { CRAFTSMAN_ACCENTS } from '@/lib/theme/craftsman'
import type { KitPage, SiteKit } from './types'

// THE CRAFTSMAN KIT (`craftsman-general`, LIVE-4332): the General kit of the public Craftsman theme, for anyone who makes things by
// hand and sells them (leather, wood, ceramics, metal, bags, jewellery). Its six pages are the same shape as the private client
// site the theme was drawn from (the forest hero, the shop with tabs and a price sort, how it is made, custom work, care and contact),
// with nothing of that client left: every word below is neutral sample copy that coaches the owner, every photo is the theme's own
// (public/sites/craftsman, LIVE-4330), and no price, name, place, date or promise is made up.
//
// Every page is built from the shared role blocks, so the owner edits every word and photo in the editor, and the skin
// (components/sites/craftsman-css.ts) dresses them: grain, the stitch, the band, Title Case blackletter.
//
// HOUSE VOICE (docs/marketing/voice-and-language-guide.md): no em dashes, no exclamation marks, no emoji. Headings are Title Case,
// as the theme's blackletter is never set in caps.

type Block = KitPage['blocks'][number]

const PHOTO = (name: string) => `/sites/craftsman/photos/${name}.webp`
const role = (type: string, props: Record<string, unknown>): Block => ({ type, props: { variant: '', tone: '', ...props } })
/** A section that sits right under the one before it (the page intros run straight into their content). */
const flush = { ...layoutDefault, spaceTop: 'none' }

/** Six sample pieces: name, category, material line, edition label, photo, crop, alt text. Prices are the owner's to write. */
const PRODUCTS = [
  ['Your Everyday Belt', 'Belts', 'Say the leather and the hardware', 'No. 001', 'belt-tan-brass-buckle', '', 'A tan leather belt with a brass buckle on an oak board'],
  ['Your Simple Wallet', 'Small goods', 'Say the leather and the stitch', '', 'wallet-chestnut-bifold', '', 'A chestnut leather wallet, open, with cream stitching'],
  ['Your Cuff', 'Bracelets', 'Say the leather and the stud', 'New', 'cuffs-tan-and-brown', '30% 55%', 'A tan leather cuff with a brass stud'],
  ['Your Everyday Tote', 'Bags', 'Say the canvas, the leather and the rivets', '', 'tote-waxed-canvas', '', 'A waxed canvas tote with tan leather handles'],
  ['Your Journal Cover', 'Small goods', 'Say the leather and the paper', 'Limited', 'journal-and-walnut-bowl', '30% 55%', 'A brown leather journal tied with a strap'],
  ['Your Second Cuff', 'Bracelets', 'Say the leather and the finish', '', 'cuffs-tan-and-brown', '75% 55%', 'A dark brown leather cuff with a brass stud'],
] as const

function pages(): KitPage[] {
  const hero = role('RoleHero', {
    variant: 'split', tone: 'band', eyebrow: 'Made by hand · Your town', title: 'Say What You Make',
    lead: 'Name what you make, what it is made from and who makes it. Two plain sentences is plenty.',
    image: PHOTO('maker-in-the-forest'), alt: 'A maker in a canvas apron holding a coiled leather belt among the trees', focus: '50% 40%',
    primaryLabel: 'Shop the Work', primaryHref: '~/shop', secondaryLabel: 'Order Custom', secondaryHref: '~/custom',
    cardImage: PHOTO('belt-tan-brass-buckle'), cardLabel: 'Your Everyday Belt', cardPrice: 'Your price', cardHref: '~/shop',
    seal: 'MADE BY HAND · ONE AT A TIME · ',
  })
  const shop = role('RoleShop', {
    variant: 'grid', eyebrow: 'The Shop', title: 'The Work', lead: 'Say what every piece has in common, in one line.', actionLabel: '', actionHref: '', filters: true,
    items: PRODUCTS.map(([name, category, detail, badge, photo, focus, alt]) => ({ name, category, price: 'Your price', detail, badge, image: PHOTO(photo), focus, alt, href: '' })),
  })
  const band = role('RoleGallery', {
    variant: 'carousel', eyebrow: 'At the bench', title: 'Made Slowly, Made to Last',
    lead: 'Say where the work is made and how long one piece takes. Swap the photo for one of your own bench.', actionLabel: '', actionHref: '',
    items: [{ image: PHOTO('hands-stitching-a-strap'), alt: 'Hands stitching a leather strap held in a wooden clamp', focus: '50% 45%', caption: '' }],
  })
  const made = role('RoleSteps', {
    variant: 'grid', tone: 'surface', eyebrow: "How it's made", title: 'One Pair of Hands', lead: '',
    items: [
      { title: 'Cut', body: 'Say what you start from and how you cut it.' },
      { title: 'Shape and Set', body: 'Say the steps done by hand: stitching, setting, shaping.' },
      { title: 'Finish and Sign', body: 'Say how a piece is finished and how you mark it as yours.' },
    ],
  })
  const custom = role('RoleStory', {
    variant: 'split', flip: true, eyebrow: 'Custom work', title: 'Made for One Person',
    lead: 'Say what someone can choose in a custom piece, and how an order starts.',
    items: [], quote: '', image: PHOTO('workshop-bench'), alt: 'A workbench under a window, with hand tools on the wall behind it', focus: '45% 50%',
    primaryLabel: 'Start a Custom Order', primaryHref: '~/custom', secondaryLabel: '', secondaryHref: '',
  })
  const talk = role('RoleContact', {
    variant: 'split', tone: 'surface', eyebrow: 'Contact', title: 'Talk to the Workshop',
    lead: 'Sizing, an order, a repair or anything else. Say who reads the messages.',
    items: [
      { label: 'Email', value: 'Your email address', href: '' },
      { label: 'Workshop', value: 'Your town', href: '' },
      { label: 'Replies', value: 'Say how soon you reply', href: '' },
    ],
    form: true, topics: 'A sizing question\nAn order\nA repair\nWholesale\nSomething else',
    primaryLabel: 'Send Message', primaryHref: '', secondaryLabel: '', secondaryHref: '', note: '',
  })

  // THE MAKER: the band, the story beside the walk through the trees, then how a piece is made.
  const makerBand = role('RoleHero', {
    variant: 'full', eyebrow: 'The maker', title: 'One Bench, One Pair of Hands', lead: '',
    image: PHOTO('hands-stitching-a-strap'), alt: 'Hands stitching a leather strap at a workbench', focus: '50% 45%',
    primaryLabel: '', primaryHref: '', secondaryLabel: '', secondaryHref: '',
  })
  const makerStory = role('RoleStory', {
    variant: 'split', eyebrow: '', title: '', lead: 'Say who makes the work, and where.',
    items: [
      { text: 'Say what you make it from and why you chose it. Name the materials plainly.' },
      { text: 'Say what you stand behind: how long a piece should last and what you do if it does not.' },
    ],
    quote: '', image: PHOTO('walk-through-the-redwoods'), alt: 'A maker walking through tall trees carrying a leather tool roll', focus: '50% 45%',
    primaryLabel: 'Shop the Work', primaryHref: '~/shop', secondaryLabel: 'Order Custom', secondaryHref: '~/custom',
  })
  const process = role('RoleSteps', {
    variant: 'strip', tone: 'surface', eyebrow: 'The process', title: 'How a Piece Is Made', lead: '',
    items: [
      { title: 'Cut', body: 'Say the first step, and the tool you do it with.' },
      { title: 'Set', body: 'Say the step that takes the longest, and why it is done by hand.' },
      { title: 'Finish', body: 'Say how a piece leaves the bench.' },
    ],
  })

  // CUSTOM: the band, the three steps of an order, then the brief (the contact form with the order types).
  const customBand = role('RoleHero', {
    variant: 'full', eyebrow: 'Custom orders', title: 'Made to Your Measure',
    lead: 'Say what a customer can choose, in one line.',
    image: PHOTO('workshop-bench'), alt: 'A quiet workshop with a long oak bench and tools on the wall', focus: '50% 55%',
    primaryLabel: '', primaryHref: '', secondaryLabel: '', secondaryHref: '',
  })
  const customSteps = role('RoleSteps', {
    variant: 'timeline', eyebrow: '', title: '', lead: '',
    items: [
      { title: 'Brief', body: 'They tell you what they want. A rough idea is enough.' },
      { title: 'Quote and Sketch', body: 'Say how soon you reply, and what you send back.' },
      { title: 'Made by Hand', body: 'Say how the work starts and how long it usually takes.' },
    ],
  })
  const brief = role('RoleContact', {
    variant: 'split', eyebrow: 'Start here', title: 'The Brief', layout: flush,
    lead: 'Say what a custom piece starts at, then ask for what you need to know.',
    items: [],
    form: true, topics: 'A custom piece\nA repair\nSomething else',
    primaryLabel: 'Send the Brief', primaryHref: '', secondaryLabel: '', secondaryHref: '', note: 'Say when payment is due.',
  })

  // CARE: the page intro, four care cards, then repairs on the band with every answer showing.
  const careIntro = role('RoleHero', {
    variant: 'split', eyebrow: 'Care and repairs', title: 'Made to Last',
    lead: 'Say how to look after what you make, in a few plain habits.',
    image: '', alt: '', primaryLabel: '', primaryHref: '', secondaryLabel: '', secondaryHref: '',
  })
  const care = role('RoleOfferings', {
    variant: 'cards', eyebrow: '', title: '', lead: '', actionLabel: '', actionHref: '', live: false, layout: flush,
    items: [
      ['Keep it dry', 'Say what to do if it gets wet.'],
      ['Feed it', 'Say what to put on it, and how often.'],
      ['Let it rest', 'Say how to store it between wears.'],
      ['The hardware', 'Say how to clean the metal parts.'],
    ].map(([title, body]) => ({ title, body, price: '', href: '', image: '' })),
  })
  const repairs = role('RoleFaq', {
    variant: 'split', tone: 'band', eyebrow: 'Repairs', title: 'Your Repair Promise', live: false, open: true,
    lead: 'Say what you fix, and for how long.',
    primaryLabel: 'Start a Repair', primaryHref: '~/visit',
    items: [
      { question: 'What do repairs cover?', answer: 'Name the repairs you take on.' },
      { question: 'What does it cost?', answer: 'Say who pays for the work and the shipping.' },
      { question: 'How long does it take?', answer: 'Say how soon a repaired piece comes back.' },
    ],
  })

  // CONTACT: the page intro, then the details and the form.
  const contactIntro = role('RoleHero', {
    variant: 'split', eyebrow: 'Contact', title: 'Get in Touch',
    lead: 'Questions about sizing, an order or a repair. Say who replies.',
    image: '', alt: '', primaryLabel: '', primaryHref: '', secondaryLabel: '', secondaryHref: '',
  })
  const contact = role('RoleContact', {
    variant: 'card', eyebrow: '', title: '', lead: '', layout: flush,
    items: [
      { label: 'Email', value: 'Your email address', href: '' },
      { label: 'Workshop', value: 'Your town. Say if visits are by appointment.', href: '' },
      { label: 'Replies', value: 'Say how soon you reply.', href: '' },
    ],
    form: true, topics: 'Sizing\nAn order\nRepairs\nWholesale\nSomething else',
    primaryLabel: 'Send Message', primaryHref: '', secondaryLabel: '', secondaryHref: '', note: '',
  })

  const seo = (title: string, description: string) => ({ title, description })
  return [
    { slug: 'home', label: 'Home', seo: seo('Your workshop', 'Say what you make by hand, what it is made from and where.'), blocks: [hero, shop, band, made, custom, talk] },
    { slug: 'shop', label: 'Shop', seo: seo('Shop', 'Say what every piece has in common.'), blocks: [shop, band, custom] },
    { slug: 'custom', label: 'Custom', seo: seo('Custom orders', 'Say what a customer can choose in a piece made for them.'), blocks: [customBand, customSteps, brief] },
    { slug: 'about', label: 'The Maker', seo: seo('The maker', 'Say who makes the work, and where.'), blocks: [makerBand, makerStory, process] },
    { slug: 'care', label: 'Care', seo: seo('Care and repairs', 'Say how to look after what you make, and what you repair.'), blocks: [careIntro, care, repairs] },
    { slug: 'visit', label: 'Contact', seo: seo('Contact', 'Questions about sizing, an order or a repair.'), blocks: [contactIntro, contact] },
  ]
}

export function craftsmanKit(): SiteKit {
  return {
    id: 'craftsman-general', version: 1, theme: 'Craftsman', niche: 'general', label: 'Workshop',
    description: 'Six pages for a maker who sells by hand: the forest hero, the shop with tabs and a price sort, how it is made, custom work, care and contact.',
    accent: CRAFTSMAN_ACCENTS.walnut.day.accent,
    pages: pages(),
  }
}
