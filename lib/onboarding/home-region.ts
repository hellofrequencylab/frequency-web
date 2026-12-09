// The home region a new member gets at the beta join (LIVE-3226, funnel audit 2026-12-08).
//
// The old /onboarding flow wrote `profiles.nexus_region_id` at its Step 3. The beta join at /join replaced it
// and wrote no region, so by 2026-12-08 one member of 91 had one, and the Thursday "This week in <region>"
// email (lib/this-week.ts matches members to Events by that id) reached nobody who joined through the beta.
//
// The beta is one market, so the rule is one question: is this person in it? Pure, unit-tested, no Supabase.
//   - no town at all: yes. Saying nothing is not a reason to hear about nothing;
//   - a town or zip in San Diego County ("Carlsbad, California, United States", "Leucadia", "92024"): yes;
//   - anywhere else ("Memphis, Tennessee, United States"): no region. We are not there yet.

/** The launch market's region: the seeded nexus_regions row North County Events are scoped to today. */
export const LAUNCH_HOME_REGION_SLUG = 'encinitas'

/** Towns of the launch market, lowercase. North County first, then the rest of San Diego County a member
 *  realistically drives from. A new town is one line here. */
const LAUNCH_MARKET_TOWNS = [
  'encinitas', 'leucadia', 'cardiff', 'olivenhain', 'carlsbad', 'oceanside', 'vista', 'san marcos', 'escondido',
  'solana beach', 'del mar', 'rancho santa fe', 'fallbrook', 'bonsall', 'valley center', 'poway', 'ramona',
  'san diego', 'la jolla', 'la mesa', 'el cajon', 'santee', 'chula vista', 'coronado', 'national city',
  'north county', 'sd county',
] as const

// Words only, single-spaced and padded, so a town or zip matches as a whole word. Not a slug: nothing is
// hyphenated or stored (lib/utils.ts slugify owns that rule).
const norm = (s: string) => ` ${(s.toLowerCase().match(/[a-z0-9]+/g) ?? []).join(' ')} `

/** True when a typed or picked place is inside the launch market. Blank is not a place: see pickHomeRegion. */
export function inLaunchMarket(location: string): boolean {
  const typed = norm(location)
  // A picked suggestion reads "Town, State, Country". One that names a state other than California is
  // elsewhere, whatever the town is called ("Buena Vista Township, Michigan, United States").
  if (location.includes(',') && !typed.includes(' california ') && !typed.includes(' ca ')) return false
  // San Diego County zip codes run 919xx to 921xx.
  if (/ 9(19|20|21)\d\d /.test(typed)) return true
  return LAUNCH_MARKET_TOWNS.some((t) => typed.includes(` ${t} `))
}

/** What a person reads for the launch market (LIVE-3273). Events are scoped to the region whose slug is
 *  `encinitas`, which made the home pill and the Thursday subject say "Encinitas" to someone in Vista or
 *  Oceanside. The slug and every stored id stay; only the words change. */
export const LAUNCH_AREA_LABEL = 'North County'

/** A region's name as a member reads it: the launch region says North County, every other its own name. */
export function regionLabel(region: { name: string; slug: string }): string {
  return region.slug === LAUNCH_HOME_REGION_SLUG ? LAUNCH_AREA_LABEL : region.name
}

/** A town as the site reads it: any launch-market town is North County; anywhere else keeps its name. */
export function areaLabel(town: string | null): string | null {
  if (!town) return null
  return inLaunchMarket(town) ? LAUNCH_AREA_LABEL : town
}

/** The region id for a join: the launch region for a blank or in-market place, null for anywhere else or
 *  when the launch region is not seeded. */
export function pickHomeRegion(location: string, regions: readonly { id: string; slug: string }[]): string | null {
  if (location.trim() && !inLaunchMarket(location)) return null
  return regions.find((r) => r.slug === LAUNCH_HOME_REGION_SLUG)?.id ?? null
}
