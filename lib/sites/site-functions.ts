import { TRAVEL_FUNCTIONS } from '@/lib/sites/travel-functions'

// THE SITE FUNCTIONS (LIVE-4934): the theme-neutral map every kit's starter pages read. One row per Frequency function
// (booking, services, reviews, posts, events, shop, groups, the first visit, plans, the letter, the gallery, team, locations,
// forms, give) names the tool it belongs to, the Space rows it needs before a site shows it, and every website section that
// draws it in any theme: the New World blocks, the Travel blocks, the any-theme role blocks, and each older kit's own
// section where that section clearly draws one function.
//
// New World reads its function list off this map (lib/sites/new-world-functions.ts derives its tools, needs, always-on list
// and site sections from here). Travel's rows are written by script from the design export (lib/sites/travel-functions.ts),
// so this map reads them rather than retyping them: a Travel row whose needs match a neutral function's joins that function,
// and the rest stay Travel's own functions here, so a Travel section always resolves.
//
// `cutKitToSpace` in lib/sites/kits/apply.ts uses `siteSectionFunction` and `cutPageToFunctions` to leave out the sections
// of a starter kit whose function needs rows the Space does not have yet. PURE: no React, no Next, no Supabase.

export type SiteTool = 'publish' | 'gather' | 'belong' | 'book' | 'learn' | 'sell'
export const SITE_TOOLS: readonly SiteTool[] = ['publish', 'gather', 'belong', 'book', 'learn', 'sell']

/** The Space rows (or the switch) a function needs before a site shows it. The first six are New World's; the rest are
 *  Travel's. A Space reader that cannot tell answers true, so a section is only ever left out for rows known to be missing. */
export type SiteHas = 'events' | 'products' | 'plans' | 'posts' | 'team' | 'groups'
  | 'booking' | 'programs' | 'depositTier' | 'eventQuestions' | 'checkin' | 'giftCards'

interface SiteFunction {
  id: string
  tool: SiteTool
  label: string
  needs: SiteHas | null
  /** The website sections that draw this function. "Type:variant" owns the block only in that variant (the `variant`
   *  prop, or a FeatureGrid's `source`); a bare type owns every other variant. */
  sections: readonly string[]
}

// The neutral rows. New World's sections come first in each row, in New World's order: its function list reads them back.
const BASE: readonly SiteFunction[] = [
  { id: 'booking', tool: 'book', label: 'Booking and availability', needs: null, sections: ['NewWorldOpenings', 'NewWorldBook', 'RoleBooking', 'SpaceBooking', 'NetworkKitInnerBook', 'ServicesBooking'] },
  { id: 'services', tool: 'book', label: 'Services and pricing', needs: null, sections: ['NewWorldOffers', 'NewWorldWayRows', 'RoleOfferings', 'SpaceOfferings', 'MidnightOfferings', 'NetworkOfferings', 'NetworkKitOfferings', 'NetworkKitInnerServices', 'DesignerServices', 'TempleKitOfferings', 'TempleKitInnerService', 'ServicesList', 'FeatureGrid:offerings'] },
  { id: 'reviews', tool: 'publish', label: 'Reviews', needs: null, sections: ['NewWorldReviews', 'RoleProof', 'SpaceReviews', 'Quote', 'CardGrid:testimonial', 'MidnightProof', 'NetworkKitProof', 'DesignerTestimonials', 'DesignerQuote', 'TempleKitProof', 'ServicesReviews'] },
  { id: 'posts', tool: 'publish', label: 'Posts and library', needs: 'posts', sections: ['NewWorldPosts', 'RoleLibrary', 'MidnightLibrary', 'NetworkKitLibrary', 'TempleKitInnerLibrary', 'ServicesPosts'] },
  { id: 'events', tool: 'gather', label: "What's Happening", needs: 'events', sections: ['NewWorldCalendar', 'RoleGatherings', 'LiveEvents', 'SpaceEvents', 'MidnightGatherings', 'NetworkEvents', 'NetworkKitGatherings', 'NetworkKitCalendar', 'TempleEvents', 'TempleWeek', 'TempleKitGatherings', 'TempleKitInnerGatherings', 'ServicesEvents', 'FreeHumanEvents', 'FeatureGrid:events', 'FeatureGrid:tickets'] },
  { id: 'shop', tool: 'sell', label: 'Shop and products', needs: 'products', sections: ['NewWorldShop', 'RoleShop', 'MidnightShop', 'NetworkMerch', 'NetworkKitShop', 'NetworkKitMerch', 'TempleKitInnerShop', 'ServicesShop'] },
  { id: 'circles', tool: 'belong', label: 'Groups', needs: 'groups', sections: ['NewWorldGroups', 'SpaceCommunity', 'NetworkCircles', 'NetworkKitCircles'] },
  { id: 'firstnight', tool: 'belong', label: 'Your first visit', needs: 'groups', sections: ['NewWorldFirstVisit'] },
  { id: 'plans', tool: 'belong', label: 'Memberships and plans', needs: 'plans', sections: ['NewWorldPlans', 'RoleMembership', 'Tiers', 'MidnightMembership', 'NetworkTiers', 'NetworkKitMembership', 'TempleTiers', 'TempleKitMembership', 'TempleKitInnerTiers', 'ServicesPlans', 'FeatureGrid:memberships'] },
  { id: 'letter', tool: 'publish', label: 'Newsletter', needs: null, sections: ['NewWorldLetter', 'RoleLetter', 'SpaceJoinList', 'MidnightLetter', 'NetworkKitLetter', 'TempleFollow', 'TempleKitLetter', 'ServicesLetter'] },
  { id: 'gallery', tool: 'publish', label: 'Gallery', needs: null, sections: ['NewWorldGallery', 'RoleGallery', 'Gallery', 'PhotoTrio', 'Image', 'NetworkMedia', 'NetworkKitSocial', 'DesignerPortfolio', 'DesignerGallery', 'TempleKitRooms', 'TempleKitGallery'] },
  { id: 'team', tool: 'publish', label: 'Team', needs: 'team', sections: ['NewWorldTeam', 'RolePeople', 'SpaceTeam', 'NetworkTeam', 'NetworkKitInnerTeam', 'TempleKitInnerTeam', 'ServicesTeam'] },
  { id: 'locations', tool: 'publish', label: 'Locations and hours', needs: null, sections: ['NewWorldWhere', 'RoleLocations', 'NetworkKitVenue', 'ServicesLocations'] },
  { id: 'forms', tool: 'book', label: 'Forms and intake', needs: null, sections: ['NewWorldAsk', 'RoleContact', 'SpaceContact', 'MidnightContact', 'NetworkContact', 'NetworkKitContact', 'DesignerInquiry', 'ServicesContact'] },
  { id: 'give', tool: 'sell', label: 'Give', needs: null, sections: ['RoleGive'] },
]

/** Sections that look like a function's but draw no Space rows: the founder card is the owner, who is never on the team
 *  list (getSpaceTeam reads operator memberships, and the owner has none). Each overrides its bare type's function. */
export const SITE_UNOWNED_SECTIONS: readonly string[] = ['RolePeople:founder']

/** Travel functions that are a neutral function under Travel's own name: the same rows needed, the same job. */
export const TRAVEL_AS_SITE: Readonly<Record<string, string>> = {
  hosts: 'team', reviews: 'reviews', places: 'locations', ask: 'forms', journal: 'posts', letter: 'letter', gallery: 'gallery',
  group: 'circles', alumni: 'plans', shop: 'shop',
}
/** The tool each Travel-only function belongs to. */
const TRAVEL_TOOL: Readonly<Record<string, SiteTool>> = {
  trips: 'gather', itinerary: 'gather', rooms: 'sell', firstday: 'belong', faq: 'publish', call: 'book', deposit: 'sell',
  travelerform: 'gather', prep: 'learn', arrival: 'gather', gift: 'sell',
}

function build(): readonly SiteFunction[] {
  const rows = BASE.map((f) => ({ ...f, sections: [...f.sections] }))
  for (const t of TRAVEL_FUNCTIONS) {
    const joins = TRAVEL_AS_SITE[t.id]
    const into = joins ? rows.find((f) => f.id === joins) : undefined
    if (into) into.sections.push(...t.site)
    else rows.push({ id: t.id, tool: TRAVEL_TOOL[t.id] ?? 'publish', label: t.label, needs: t.needs, sections: [...t.site] })
  }
  return rows
}

export const SITE_FUNCTIONS: readonly SiteFunction[] = build()

/** Functions every site gets whatever its tools (New World's record.js ALWAYS). */
export const SITE_ALWAYS: readonly string[] = ['reviews', 'team', 'locations', 'forms', 'letter', 'gallery', 'posts', 'circles', 'firstnight']

const OWNER: ReadonlyMap<string, string | null> = new Map<string, string | null>([
  ...SITE_FUNCTIONS.flatMap((f) => f.sections.map((s) => [s, f.id] as [string, string])),
  ...SITE_UNOWNED_SECTIONS.map((s) => [s, null] as [string, null]),
])

/** One function by id, or undefined. */
export function siteFunction(id: string): SiteFunction | undefined {
  return SITE_FUNCTIONS.find((f) => f.id === id)
}

/** Which function a website section draws, or undefined for a section every site keeps (the hero, the story, the steps,
 *  the questions and the rest). A "Type:variant" entry owns the block in that variant; any other variant goes to the
 *  entry that names the bare type. */
export function siteSectionFunction(type: string, variant?: string): string | undefined {
  const key = variant ? `${type}:${variant}` : null
  if (key && OWNER.has(key)) return OWNER.get(key) ?? undefined
  return OWNER.get(type) ?? undefined
}

/** The functions a site turns on: its tools' functions plus the always-on ones, less any whose rows the Space does not carry. */
export function siteFunctionsFor(tools: readonly SiteTool[], has: (h: SiteHas) => boolean): SiteFunction[] {
  return SITE_FUNCTIONS.filter((f) => (tools.includes(f.tool) || SITE_ALWAYS.includes(f.id)) && (f.needs === null || has(f.needs)))
}

interface SectionBlock { type: string; props?: Record<string, unknown> }

/** The variant a block is drawn in, for the resolver: its `variant`, else the live `source` a FeatureGrid reads. */
export function sectionVariant(block: SectionBlock): string | undefined {
  const v = block.props?.variant ?? block.props?.source
  return typeof v === 'string' && v ? v : undefined
}

/** Which function a block draws, through the theme-neutral map. A theme may pass a narrower reader of the same map (New World
 *  passes newWorldSectionFunction, which reads only its own blocks). */
export type SectionFunctionOf = (block: SectionBlock) => string | undefined
const mapFunctionOf: SectionFunctionOf = (block) => siteSectionFunction(block.type, sectionVariant(block))

/** Whether a page keeps this block when `on` names the functions that are on: a block tied to no function always stays. */
export function keepsSection(block: SectionBlock, on: readonly string[] | ReadonlySet<string>, functionOf: SectionFunctionOf = mapFunctionOf): boolean {
  const fn = functionOf(block)
  return fn === undefined || (Array.isArray(on) ? on.includes(fn) : (on as ReadonlySet<string>).has(fn))
}

/** A page keeps a function's section only when that function is on, then renumbers the numbered sections so the count reads
 *  01, 02, 03 with no gaps. A page that would end up empty keeps its first section (its hero). */
export function cutPageToFunctions<B extends SectionBlock>(blocks: readonly B[], on: readonly string[] | ReadonlySet<string>, functionOf: SectionFunctionOf = mapFunctionOf): B[] {
  let i = 0
  const kept = blocks.filter((b) => keepsSection(b, on, functionOf))
  return (kept.length === 0 && blocks.length > 0 ? blocks.slice(0, 1) : kept)
    .map((b) => (typeof b.props?.index === 'string' && b.props.index !== '' ? { ...b, props: { ...b.props, index: String(++i).padStart(2, '0') } } : b))
}

/** What a Space carries, as a reader answers it: true or false per row kind it can tell, and nothing for one it cannot. */
export type SiteHasRows = Partial<Record<SiteHas, boolean>>

/** The `has` a cut reads from a Space's rows. A row kind the reader could not tell counts as present, so a section is only
 *  left out when its rows are known to be missing. */
export function siteHasFrom(rows: SiteHasRows): (h: SiteHas) => boolean {
  return (h) => rows[h] !== false
}

/** What a Space carries, from the rows the website editor already reads (lib/spaces/content-data.ts, the New World bag and
 *  the site journal). Structural, so this module stays pure. */
export function spaceSiteHas(input: {
  events?: readonly unknown[]
  community?: readonly unknown[]
  team?: readonly unknown[]
  practices?: { practices: readonly unknown[]; journeys: readonly unknown[] } | null
  booking?: { enabled?: boolean } | null
  journal?: readonly unknown[] | null
  products?: readonly unknown[] | null
  plans?: readonly unknown[] | null
}): SiteHasRows {
  const programs = (input.practices?.practices.length ?? 0) + (input.practices?.journeys.length ?? 0) > 0
  const rows: SiteHasRows = {
    events: (input.events?.length ?? 0) > 0,
    groups: (input.community?.length ?? 0) > 0,
    team: (input.team?.length ?? 0) > 0,
    programs,
    posts: programs || (input.journal?.length ?? 0) > 0,
  }
  if (input.booking) rows.booking = !!input.booking.enabled
  if (input.products) rows.products = input.products.length > 0
  if (input.plans) rows.plans = input.plans.length > 0
  return rows
}
