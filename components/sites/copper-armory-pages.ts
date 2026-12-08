// THE CONSCIOUS COPPER ARMORY KIT PAGES AND WORDS (LIVE-3171). A plain module, never 'use client', so the server half
// (copper-armory-public.tsx) and the client kit (copper-armory-site.tsx) share one list (the LIVE-3162 lesson: a server
// file that reads a const out of a client module gets a client reference, not the array, and the page 500s).
//
// The words are the owner's own, verbatim from the Claude Design export "Conscious Copper Armory Design System"
// (templates/website/data.js): the Ethos, the copper education, the care answers, the product details and the steps.
// Products, events, groups, the library and plans are never written here: they are read live from the Space.

/** Every page address the kit draws. Book, Membership, Groups and Library draw only while the Space has them. */
export const COPPER_ARMORY_PAGES = ['home', 'about', 'product', 'checkout', 'contact', 'whats-on', 'join', 'book', 'membership', 'groups', 'library'] as const
export type CopperArmoryPage = (typeof COPPER_ARMORY_PAGES)[number]

/** Pages that only exist while the Space has the feature behind them; anywhere else they fall through. */
export const COPPER_ARMORY_FEATURE_PAGES: Partial<Record<CopperArmoryPage, 'booking' | 'plans' | 'circles' | 'journeys'>> = {
  book: 'booking',
  membership: 'plans',
  groups: 'circles',
  library: 'journeys',
}

export const COPPER_ARMORY_LABEL: Record<CopperArmoryPage, string> = {
  home: 'Shop',
  about: 'About',
  product: 'Product',
  checkout: 'Checkout',
  contact: 'Contact',
  'whats-on': "What's happening",
  join: 'Join the list',
  book: 'Book',
  membership: 'Membership',
  groups: 'Groups',
  library: 'Library',
}

const META: Record<CopperArmoryPage, { title: string; description: string }> = {
  home: { title: 'Conscious Copper Armory · Hand-forged copper, San Diego', description: 'Hand-coiled, 10-gauge bare copper cuffs, rings, pendants and hand pieces, custom-fitted and made to order in San Diego, California.' },
  about: { title: 'Our Ethos | Conscious Copper Armory', description: 'The forge and the guarantee: lifetime exchange, polish and repair on every piece, made by hand in San Diego, California.' },
  product: { title: 'The Armory | Conscious Copper Armory', description: 'Made to order from bare copper and fitted to you. Lifetime exchange, polish and repair.' },
  checkout: { title: 'Checkout | Conscious Copper Armory', description: 'Claim your hardware.' },
  contact: { title: 'Contact | Conscious Copper Armory', description: 'Send a measurement, describe the piece you have in mind, or ask where we are popping up next.' },
  'whats-on': { title: "What's Happening | Conscious Copper Armory", description: 'Pop-ups, fitting days and workshops in San Diego, California.' },
  join: { title: 'Get the Restock Call | Conscious Copper Armory', description: 'Small batches drop on Fridays. The list hears first.' },
  book: { title: 'Book a Time | Conscious Copper Armory', description: 'Pick a way in, pick a time. A name and an email is all we need.' },
  membership: { title: 'Membership | Conscious Copper Armory', description: 'Ways to belong, side by side with their prices.' },
  groups: { title: 'Groups | Conscious Copper Armory', description: 'Every group we run, and where each one meets.' },
  library: { title: 'Library | Conscious Copper Armory', description: 'Guides, posts and recordings.' },
}

/** Title and description for a kit page; siteMetadata adds the canonical and share card it already builds. */
export function copperArmoryMeta(page: CopperArmoryPage): { title: string; description: string } {
  return META[page]
}

/** The site address of a kit page: Home is the site root. */
export function copperArmoryHref(siteBase: string, page: CopperArmoryPage, anchor?: string): string {
  const path = page === 'home' ? (siteBase || '/') : `${siteBase}/${page}`
  return anchor ? `${path}#${anchor}` : path
}

export const CCA_ASSETS = '/sites/copper-armory/'

export const CCA_PRODUCT_DETAILS = [
  { title: 'The Metal', body: '10-gauge bare copper. No plating, no lacquer, no alloy between you and the metal. It will darken with wear. That patina is yours.' },
  { title: 'Fit & Sizing', body: 'Pick the closest size and we hammer it to fit. For custom sizing, choose Custom and send a wrist, bicep or finger measurement in inches. At a pop-up we fit it on the spot.' },
  { title: 'Care', body: 'Wear it. When you want the raw luster back, rub it with lemon juice and salt, rinse and dry. Or send it in and we polish it for free, forever.' },
  { title: 'The Lifetime Guarantee', body: 'Lifetime exchange, lifetime polish, lifetime repair. If it breaks, we fix it. Period.' },
]

export const CCA_CARE_FAQ = [
  { title: 'Will it turn my skin green?', body: 'It can. Bare copper reacts with sweat and skin oils and can leave a green film on your skin. It is harmless and washes off with soap and water. Keeping the piece clean and dry cuts it down.' },
  { title: 'How do I bring back the shine?', body: 'Rub the piece with lemon juice and salt, or vinegar and salt, then rinse and dry it fully. For the original blazing finish, bring it to a pop-up or send it in. We polish it for free, forever.' },
  { title: 'Can I wear it in water?', body: 'Yes. Water will not hurt it, but it speeds up the patina. Dry it after the shower, the pool or the ocean if you want to keep it bright.' },
  { title: 'It no longer fits. Now what?', body: 'Bring or send it back. We re-shape it, or swap it for a different fit, no questions asked.' },
  { title: 'What does lifetime repair cover?', body: 'Bent, snapped, crushed, stepped on. We repair, re-shape, or re-forge it at no cost.' },
  { title: 'How do I send a piece in?', body: 'Message the forge. We reply with where to send it, or the next pop-up where you can hand it over in person.' },
]

export const CCA_STEPS = [
  { title: 'Pick Your Hardware', body: 'Choose a cuff, ring, pendant or hand piece from the Armory.' },
  { title: 'Get Measured', body: 'Send us a measurement in inches, or get measured in person at a pop-up.' },
  { title: 'We Forge It', body: 'We coil and hammer your piece by hand, to your fit, in small batches.' },
  { title: 'Wear It for Life', body: 'Exchange, polish and repair are free, forever.' },
]

export const CCA_BOOK_FACTS = [
  { title: 'A reminder the day before', body: 'We email you the time and the place.' },
  { title: 'Change it any time', body: 'Move or cancel from the link in your booking email.' },
  { title: 'Bring someone', body: 'Fittings are quick. A friend can get measured too.' },
]

export const CCA_FINGER_MAP = [
  { title: 'Thumb: Sovereignty', body: 'Project sovereignty.' },
  { title: 'Index: Direction', body: 'Leadership. Project external intent.' },
  { title: 'Middle: Structure', body: 'Willpower. Anchor your central load.' },
  { title: 'Ring: Bonding', body: 'Commitment. Define relational alliance.' },
  { title: 'Pinky: Mastery', body: 'Self-competence. Dictate precision and nuance.' },
]

/** The Ethos (the owner's guarantee), with the Night raster icon; Day swaps to the line-art svg of the same name. */
export const CCA_ETHOS = [
  { icon: 'icons/hammer', title: 'Lifetime Exchange', body: 'Your body changes, your style shifts, or you need a different fit? Bring or send your piece back anytime. We will swap it out to ensure it remains your perfect daily companion, no questions asked.' },
  { icon: 'icons/cloth', title: 'Lifetime Polish', body: 'Copper tells your story, but whenever you want to bring back that original, blazing raw luster, bring it to any of our pop-ups or send it in. We will professionally polish it for free, forever.' },
  { icon: 'icons/wrenches', title: 'Lifetime Repair', body: 'Built for daily wear, but if life ever gets heavy and your hardware needs some attention, we will repair, re-shape, or re-forge it at no cost. If it breaks, we fix it. Period.' },
]

/** Copper education: the owner's own brand copy, kept verbatim (flagged to the owner as their claims to stand behind). */
export const CCA_EDU = [
  { icon: 'icons/ankh', title: 'Four Millennia of Medicine', body: 'Ancient Egyptians recorded using copper to sterilize wounds and purify water in 2400 BC. From Aztec remedies to Hippocrates prescribing it for circulatory support, early civilizations understood the natural protective power of this first human metal.' },
  { icon: 'icons/cell', title: 'Biological Essential', body: 'An essential trace mineral, copper is vital for the human body. It acts as a key cofactor in producing collagen and elastin, supports immune defense, protects cells from oxidative stress, and helps build red blood cells. Balance starts at the cellular level.' },
  { icon: 'icons/bolt', title: 'Skin-Absorbed Vitality', body: "Your body absorbs trace copper ions naturally through the skin (transdermal absorption). Topical wear helps optimize systemic balance, promotes natural tissue repair, and supports your body's natural purification, keeping you conductive and resilient." },
]

/** The gallery on About: the design's own product photos of the owner's work. */
export const CCA_GALLERY = [
  { image: 'products/twin-spiral-table.webp', alt: 'Twin spiral arm cuff on a table' },
  { image: 'products/spiral-pendant-grass.webp', alt: 'Twin spiral pendant on grass', position: 'center 55%' },
  { image: 'products/infinity-ring-worn.webp', alt: 'Coil ring, worn', position: 'center 60%' },
  { image: 'products/triple-spiral-ring-table.webp', alt: 'Triple spiral ring', position: 'center 30%' },
  { image: 'products/hand-spiral-worn.webp', alt: 'Hand piece, worn', position: 'center 40%' },
]

export const CCA_PLACE = 'San Diego, California'
