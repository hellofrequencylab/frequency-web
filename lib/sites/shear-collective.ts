import type { WebsiteSnapshot } from './editor/state'

// This published Shear site has its own intake form and catalog. The Space still
// fulfills earlier orders and bookings independently of the public website.
export function isShearCollectiveSite(slug: string | undefined, website: (Pick<WebsiteSnapshot, 'theme' | 'chrome'> & Partial<Pick<WebsiteSnapshot, 'pages'>>) | null): boolean {
  if (slug !== 'shearkarma' || website?.theme !== 'Shear') return false
  return (website.chrome?.name === 'Shear Karma Healing Collective' &&
    website.chrome.tagline === 'Healing Collective · Carlsbad, California') ||
    (!!website.pages?.some((p) => p.slug === 'rooms') && website.pages.some((p) => p.slug === 'practitioners'))
}

// Exact former public paths only. New products, plans and writing remain routable.
const previousDoors = new Map<string, 'practitioners' | 'visit' | 'memberships' | 'shop' | 'gone' | 'gatherings'>([
  ['book', 'practitioners'],
  ['spotlight', 'gatherings'],
  ['contact', 'visit'],
  ['join/efe47aad-fe7f-4e4d-bc3a-5df42a1c4a91', 'memberships'],
  ['join/98f3b9ef-7975-46a7-a4f0-565f179e1177', 'memberships'],
  ['join/9e9e7d50-1a0e-482e-8cd3-732d011092fa', 'memberships'],
  ['join/abc2d4c3-09ac-48d0-adfc-d4d6e54141ab', 'memberships'],
  ['shop/f508e362-3366-489b-9299-3675b2aca86e', 'shop'],
  ['shop/7c0032c2-618f-45a3-a06c-ef8ce7d6173e', 'shop'],
  ['shop/a37298e6-0d34-409b-a234-63042c708e6b', 'shop'],
  ['shop/71bc5bed-89a1-4af5-89dd-d25a11098fdf', 'shop'],
  ['shop/541c3871-27b3-4bea-b712-be2ba7ae4374', 'shop'],
  ['journal/journey-the-journey-9li5eb', 'gone'],
])

export function shearCollectiveDestination(page: string, item?: string) {
  return previousDoors.get((item ? page + '/' + item : page).toLowerCase()) ?? null
}

// The Collective uses one calendar for room and practitioner availability.
// Only the two public entry points move. Existing booking and order management stay on Frequency.
export function collectiveSpaceLink(
  slug: string,
  site: Parameters<typeof isShearCollectiveSite>[1],
  page: 'practitioners' | 'memberships',
) {
  if (!isShearCollectiveSite(slug, site) || !site?.pages?.some(p => p.slug === page)) return null
  return 'https://shearkarma.frequencylocal.com/' + page + (page === 'practitioners' ? '#appointments' : '')
}
