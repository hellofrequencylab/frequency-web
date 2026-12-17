// THE ALLOY KIT PAGES AND WORDS. A plain module, never 'use client', so the server half (alloy-public.tsx) and the client
// kit (alloy-site.tsx) share one list (the LIVE-3162 lesson: a server file that reads a const out of a client module gets a
// client reference, not the array, and the page 500s).
//
// Alloy is a theme anyone can wear, so the words here are the kit's own plain labels and never a business's promises: no
// guarantee, no policy, no claim about a material. Everything a visitor reads about the business is the Space's own (its
// name, tagline, about, FAQ, reviews, shop, events, plans, groups, library and booking), read live on the server.

import type { AlloyIconName } from './alloy-kit'

/** Every page address the kit draws. Book, Membership, Groups and Library draw only while the Space has them. */
export const ALLOY_PAGES = ['home', 'about', 'product', 'checkout', 'contact', 'whats-on', 'join', 'book', 'membership', 'groups', 'library'] as const
export type AlloyPage = (typeof ALLOY_PAGES)[number]

/** Pages that only exist while the Space has the feature behind them; anywhere else they fall through. */
export const ALLOY_FEATURE_PAGES: Partial<Record<AlloyPage, 'booking' | 'plans' | 'circles' | 'journeys'>> = {
  book: 'booking',
  membership: 'plans',
  groups: 'circles',
  library: 'journeys',
}

export const ALLOY_LABEL: Record<AlloyPage, string> = {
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

const DESCRIPTION: Record<AlloyPage, string> = {
  home: 'The shop: every piece, its price and how to get it.',
  about: 'Who we are, how we work and where to find us.',
  product: 'The details, the price and how to get it.',
  checkout: 'Claim your pieces.',
  contact: 'Ask a question, describe what you have in mind, or ask where we are next.',
  'whats-on': 'Pop-ups, open days and workshops.',
  join: 'A short note when something new is ready. Nothing else.',
  book: 'Pick a way in, pick a time. A name and an email is all we need.',
  membership: 'Ways to belong, side by side with their prices.',
  groups: 'Every group we run, and where each one meets.',
  library: 'Guides, posts and recordings.',
}

const TITLE: Record<AlloyPage, string> = {
  home: '',
  about: 'About',
  product: 'Shop',
  checkout: 'Checkout',
  contact: 'Contact',
  'whats-on': "What's Happening",
  join: 'Join the List',
  book: 'Book a Time',
  membership: 'Membership',
  groups: 'Groups',
  library: 'Library',
}

/** Title and description for a kit page, under the Space's own name; siteMetadata adds the canonical and share card. */
export function alloyMeta(page: AlloyPage, name: string, tagline?: string | null): { title: string; description: string } {
  const line = tagline?.trim()
  return {
    title: page === 'home' ? (line ? `${name} · ${line}` : name) : `${TITLE[page]} | ${name}`,
    description: page === 'home' && line ? line : DESCRIPTION[page],
  }
}

/** The site address of a kit page: Home is the site root. */
export function alloyHref(siteBase: string, page: AlloyPage, anchor?: string): string {
  const path = page === 'home' ? (siteBase || '/') : `${siteBase}/${page}`
  return anchor ? `${path}#${anchor}` : path
}

/** The kit's art: the workshop at night, the hammered iron, the engraved circle and the forged objects in each metal (no business's
 *  photographs or marks). */
export const ALLOY_ASSETS = '/sites/alloy/'

/** How buying works on an Alloy site. True of every Space: the cart is a claim list, a piece pays on its own Frequency page
 *  or is claimed by message, and the owner replies. */
export const ALLOY_STEPS = [
  { title: 'Pick a Piece', body: 'Browse the shop and claim what calls to you.', icon: 'ring' },
  { title: 'Claim It', body: 'Pay by card where a piece offers it, or send your claim with any notes.', icon: 'flame' },
  { title: 'Hear Back', body: 'We confirm by email with delivery or pickup.', icon: 'grimoire' },
  { title: 'Hold It', body: 'Shipped to you, or picked up in person.', icon: 'key' },
] satisfies { title: string; body: string; icon: AlloyIconName }[]

export const ALLOY_BOOK_FACTS = [
  { title: 'A reminder the day before', body: 'We email you the time and the place.', icon: 'candle' },
  { title: 'Change it any time', body: 'Move or cancel from the link in your booking email.', icon: 'ouroboros' },
  { title: 'Bring someone', body: 'A friend is welcome to come along.', icon: 'cauldron' },
] satisfies { title: string; body: string; icon: AlloyIconName }[]
