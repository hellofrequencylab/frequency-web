// The "become a partner" pitch (Daniel 2026-12-27): with no real partners yet, every partners
// section shows this short ask instead of an empty grid. One copy, read by /partners and the
// Partners section of /discover/spaces, so the two never drift. Client-safe (plain strings).

export const PARTNER_PITCH = {
  title: 'Become a Frequency partner',
  body: 'Run a café, studio or shop that loves its neighbors? Offer members a small perk and we’ll send the community through your door. Tell us about your place and the team will get you set up.',
  ctaLabel: 'Become a partner',
  ctaHref: '/partners/join',
} as const
