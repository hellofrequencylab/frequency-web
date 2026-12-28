// THE TRAVEL SPACE PAGE AND SPACE SPOTLIGHT (LIVE-3233). PURE: no React, no Next, no Supabase.
// Two things a Travel Space wears outside its website, both from the design export:
//
//  1. Its Spotlight content (travelSpacePage): the six layouts of ui_kits/spotlight/spotlight.js drawn from the Space's own
//     parts. The doors are the feature map's (lib/sites/travel-functions.ts), one per function the Space has on, each opening
//     the Space page tab the map names for it. A switched function needs BOTH the Space's switch and its rows; the trips and
//     traveler-notes doors also wait for a first trip and a first note, as the export's empty state draws them.
//  2. Its Space page dressing (TRAVEL_SPACE_PAGE_CSS, TRAVEL_SPACE_TAB_CARDS): ui_kits/space/index.html. The theme fence in
//     frequency/README.md is binding: Travel dresses ONLY the header band and the cards in the tab body. The bar, the rail,
//     the tabs and their names stay Frequency's. The Space page takes no tab names from a theme (lib/spaces/profile-nav.ts
//     builds them), so the export's `spaceTabs` are used here only to find each function's own tab, never to rename one.

import type { Space } from '@/lib/spaces/types'
import { spaceFunctionDef, spaceFunctionEnabled } from '@/lib/spaces/functions'
import { mayWearTheme, readSiteStyle } from '@/lib/theme/site-style'
import type { SpaceSpotlightFacts } from '@/lib/spotlight/space-kit-page'
import { TRAVEL_SPOTLIGHT_HEADLINE, travelSpotlightDoors, type TravelSpotlightContent, type TravelSpotlightNeed, type TravelSpotlightTrip } from '@/lib/spotlight/travel-kit-content'

/** Each tab of the export's Space page (`spaceTabs`), as the Space page's own tab path. The label is the export's; the tab a
 *  visitor reads keeps the platform's name ("What's happening" is the calendar tab's own name). '' is the Space's home. */
const TAB_PATH: Record<string, string> = {
  "What's happening": 'calendar', Book: 'book', Groups: 'circles', Programs: 'journeys', Shop: 'shop', Membership: 'memberships', Reviews: 'reviews', Posts: 'community', About: '',
}

/** The Space function (lib/spaces/functions.ts) behind each switched Travel function: its Module Manager switch. */
const SWITCH: Record<string, string> = {
  call: 'availability', group: 'circles', prep: 'journeys', gift: 'shop', shop: 'shop', alumni: 'memberships', deposit: 'events', travelerform: 'events', arrival: 'qr',
}

/** The cards the export draws in each tab body (ui_kits/space/index.html `TABS`): the Travel blocks, each with its layout, and
 *  whether the tab is always there or only with its function switched on. The dressing wraps these and nothing else. */
export const TRAVEL_SPACE_TAB_CARDS: readonly { tab: string; on: 'always' | 'switched'; cards: readonly string[] }[] = [
  { tab: "What's happening", on: 'always', cards: ['TravelTrips:cards', 'TravelPastTrips'] },
  { tab: 'Book', on: 'switched', cards: ['TravelCall'] },
  { tab: 'Groups', on: 'switched', cards: ['TravelGroup'] },
  { tab: 'Programs', on: 'switched', cards: ['TravelPrep'] },
  { tab: 'Shop', on: 'switched', cards: ['TravelGift', 'TravelShop'] },
  { tab: 'Membership', on: 'switched', cards: ['TravelAlumni:tiers'] },
  { tab: 'Reviews', on: 'always', cards: ['TravelPostcards'] },
  { tab: 'Posts', on: 'always', cards: ['TravelJournal'] },
  { tab: 'About', on: 'always', cards: ['TravelFirstDay', 'TravelHosts', 'TravelPlaces:band', 'TravelGallery:mosaic', 'TravelFaq:accordion', 'TravelAsk:card', 'TravelLetter:inline'] },
]

/** The Space page skin: the header band (`.sx-band`, `.sx-id`) and the tab body (`.sx-body`), the export's rules ported by
 *  script (tokens renamed --tv-*, the Sample label rule dropped, the frame's canvas and text read from the app's own tokens). */
export const TRAVEL_SPACE_PAGE_CSS = `[data-house-theme="travel"].sx-band{position:relative;border-radius:var(--tv-radius-panel);overflow:hidden;background:var(--tv-bg-canvas);box-shadow:var(--tv-shadow-soft)}
[data-house-theme="travel"].sx-band .tv-ph{border-radius:0;aspect-ratio:auto;height:clamp(160px,24vw,300px)}
[data-house-theme="travel"] .sx-id{display:flex;flex-wrap:wrap;align-items:flex-end;gap:16px 20px;padding:0 clamp(16px,3vw,32px) 24px;margin-top:-44px;position:relative}
[data-house-theme="travel"] .sx-id .tv-avatar{box-shadow:0 0 0 5px var(--tv-bg-canvas);background:var(--tv-lagoon-700);color:var(--tv-paper-100)}
[data-house-theme="travel"] .sx-id h1{font-size:clamp(30px,4vw,48px)}
[data-house-theme="travel"] .sx-id>div{flex:1 1 260px;padding-top:52px}
[data-house-theme="travel"].sx-body{background:transparent!important;--tv-bg-canvas:var(--color-canvas);--tv-bg-sunken:var(--color-canvas);--tv-gutter:0px;--tv-section:28px;margin-top:8px}
[data-house-theme="travel"].sx-body .tv-sec,[data-house-theme="travel"].sx-body .tv-sec--sunken{background:transparent;border-radius:0;box-shadow:none;margin:0}[data-house-theme="travel"].sx-body .tv-sec--sunken::before{display:none}[data-house-theme="travel"].sx-body .tv-sec--sunken>.tv-wrap{width:100%}
[data-house-theme="travel"].sx-body .tv-head{margin-bottom:20px}[data-house-theme="travel"].sx-body .tv-head h2{font-size:var(--tv-display-sm)}
[data-house-theme="travel"].sx-body{color:var(--color-text)}
`

/** What the Space's live read gives the Spotlight (the page's own request-cached read, mapped by the component). */
export interface TravelSpaceLive {
  trips: TravelSpotlightTrip[]
  hosts: TravelSpotlightContent['hosts']
  about: string
  /** The Space's booking page when it takes bookings, else null. */
  bookHref: string | null
  circles: boolean
  reviews: boolean
  programs: boolean
  /** The Space's cheapest gift card as its product prints it, while the shop is on (LIVE-4913), else null. */
  gift?: TravelSpotlightContent['gift']
  /** The Space's first products while the shop is on (LIVE-4913): names, picture and page. */
  shop?: TravelSpotlightContent['shop']
}

/** The Travel Spotlight for this Space, or null when the Space does not wear (or may not wear) the theme. With no live read
 *  (`live` null) every door that needs rows stays shut, so only the letter is offered. */
export function travelSpacePage(
  space: Pick<Space, 'slug' | 'name' | 'brandName' | 'brandLogoUrl' | 'coverImageUrl' | 'preferences' | 'entitlements'>,
  facts: Pick<SpaceSpotlightFacts, 'tagline' | 'appOrigin'>,
  live: TravelSpaceLive | null,
): TravelSpotlightContent | null {
  const style = readSiteStyle(space.preferences)
  if (style.theme !== 'travel' || !mayWearTheme('travel', space.slug)) return null
  const base = `${facts.appOrigin ?? ''}/spaces/${space.slug}`
  const name = space.brandName?.trim() || space.name
  const trips = live?.trips ?? []
  const switchedOn = (id: string) => {
    const def = spaceFunctionDef(SWITCH[id] ?? '')
    return !!def && spaceFunctionEnabled(space, def)
  }
  // The rows the live read can vouch for. Gift cards and products are read with the shop on (LIVE-4913); posts and plans have
  // no reader on this page yet, so their doors stay shut rather than open onto an empty tab.
  const gift = switchedOn('gift') ? (live?.gift ?? null) : null
  const shop = switchedOn('shop') ? (live?.shop ?? []) : []
  const has = (need: TravelSpotlightNeed) =>
    need === 'team' ? (live?.hosts.length ?? 0) > 0 : need === 'booking' ? !!live?.bookHref : need === 'groups' ? !!live?.circles : need === 'programs' ? !!live?.programs : need === 'giftCards' ? !!gift : need === 'products' ? shop.length > 0 : false
  const doors = travelSpotlightDoors(switchedOn, has, (fn) => {
    if (fn.id === 'trips') return trips.length ? `${base}/calendar` : null
    if (fn.id === 'reviews') return live?.reviews ? `${base}/reviews` : null
    if (fn.id === 'call') return live?.bookHref ?? null
    // The gift door opens the cheapest gift card's own page, where it is bought.
    if (fn.id === 'gift') return gift?.href ?? null
    // The letter is signed up for on the Spotlight itself (the export's own `#letter`).
    if (fn.id === 'letter') return '#letter'
    const path = TAB_PATH[fn.space]
    return path === undefined ? null : path ? `${base}/${path}` : base
  })
  const line = facts.tagline?.trim() || null
  return {
    name,
    line,
    initial: name.trim().charAt(0).toUpperCase(),
    logo: space.brandLogoUrl ?? null,
    cover: space.coverImageUrl ?? null,
    headline: line ?? TRAVEL_SPOTLIGHT_HEADLINE,
    about: live?.about.trim() ?? '',
    mode: style.dials?.register === 'night' ? 'night' : 'day',
    doors,
    trips,
    hosts: live?.hosts ?? [],
    gift,
    shop,
    letterSlug: space.slug,
  }
}
