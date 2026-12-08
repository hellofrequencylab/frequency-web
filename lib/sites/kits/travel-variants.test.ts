import { describe, expect, it } from 'vitest'
import { travelBlocks } from '@/components/page-editor/blocks/travel'
import { config } from '@/lib/page-editor/config'
import { RESERVED_WEBSITE_SLUGS } from '@/lib/sites/editor/state'
import { TRAVEL_FUNCTIONS, travelSectionFunction } from '@/lib/sites/travel-functions'
import { applyKit } from './apply'
import { loadKit } from './registry'
import { travelKit } from './travel-variants'

// The design export's own page list (frequency/travel-presentation.json `pages`), written here by script, never retyped. An entry
// in brackets is not a block (the Trips filters, the Trip key facts, the Post article) and "(phones)" is the export's note.
const EXPORT_PAGES: Record<string, string[]> = {
  "404": [
    "Travel404"
  ],
  "Home": [
    "TravelHero:full",
    "TravelPerks:intro",
    "TravelTripFeature",
    "TravelTrips:rail",
    "TravelSteps:route",
    "TravelHosts",
    "TravelPostcards:wall",
    "TravelLetter:band",
    "TravelClose:band"
  ],
  "Trips": [
    "TravelPageHead:photo",
    "(filters: month, place)",
    "TravelTrips:timeline",
    "TravelPlaces:list",
    "TravelPastTrips",
    "TravelLetter:band",
    "TravelClose:center"
  ],
  "Trip": [
    "TravelHero:trip",
    "(one paragraph + key facts)",
    "TravelItinerary",
    "TravelIncluded",
    "TravelRooms:deposit",
    "TravelBeforeYouGo",
    "TravelFirstDay",
    "TravelHosts",
    "TravelGettingThere",
    "TravelFaq:accordion",
    "TravelPostcards:quote",
    "TravelClose:band",
    "TravelBookBar (phones)"
  ],
  "About": [
    "TravelPageHead:photo",
    "TravelStory:long",
    "TravelPerks:strip",
    "TravelStatement:photo",
    "TravelHosts",
    "TravelPartners",
    "TravelPlaces:list",
    "TravelBusiness",
    "TravelClose:band"
  ],
  "BookACall": [
    "TravelPageHead:photo",
    "TravelCall:page",
    "TravelPostcards:quote",
    "TravelFaq:two-column",
    "TravelHosts:grid",
    "TravelClose:center"
  ],
  "FieldNotes": [
    "TravelPageHead:photo",
    "TravelJournal:featured",
    "TravelJournal:list",
    "TravelLetter:band",
    "TravelTrips:rail"
  ],
  "Post": [
    "TravelPageHead:plain",
    "(article prose)",
    "TravelJournal:list",
    "TravelLetter:band"
  ],
  "Gallery": [
    "TravelPageHead:photo",
    "TravelGallery:mosaic",
    "TravelGallery:sheet",
    "TravelPastTrips",
    "TravelPostcards:quote",
    "TravelClose:center"
  ],
  "Gift": [
    "TravelPageHead:photo",
    "TravelGift",
    "TravelSteps:route",
    "TravelTrips:rail",
    "TravelFaq:two-column"
  ],
  "Alumni": [
    "TravelPageHead:photo",
    "TravelAlumni:tiers",
    "TravelGroup",
    "TravelPrep",
    "TravelTrips:rail",
    "TravelPostcards:wall"
  ],
  "Contact": [
    "TravelPageHead:photo",
    "TravelAsk:form",
    "TravelCall:card",
    "TravelPlaces:band",
    "TravelBusiness"
  ]
}
/** Each block's default layout and its layouts (the same file's `blocks`). */
const EXPORT_DEFAULT: Record<string, string> = {"TravelHeader": "bar", "TravelPageHead": "photo", "TravelFooter": "full", "TravelBookBar": "bar", "Travel404": "center", "TravelHero": "full", "TravelPerks": "intro", "TravelStatement": "photo", "TravelStory": "long", "TravelSteps": "route", "TravelTripFeature": "featured", "TravelTrips": "rail", "TravelPastTrips": "strip", "TravelPlaces": "list", "TravelItinerary": "days", "TravelIncluded": "split", "TravelRooms": "tiers", "TravelBeforeYouGo": "rows", "TravelFirstDay": "card", "TravelGettingThere": "rows", "TravelArrival": "card", "TravelHosts": "hosts", "TravelPartners": "band", "TravelGroup": "card", "TravelPostcards": "wall", "TravelGallery": "mosaic", "TravelCall": "card", "TravelAsk": "form", "TravelFaq": "two-column", "TravelBusiness": "strip", "TravelLetter": "band", "TravelJournal": "list", "TravelPrep": "route", "TravelAlumni": "card", "TravelGift": "featured", "TravelShop": "grid", "TravelClose": "band"}
const EXPORT_VARIANTS: Record<string, string[]> = {"TravelHeader": ["bar", "over"], "TravelPageHead": ["photo", "plain"], "TravelFooter": ["full"], "TravelBookBar": ["bar"], "Travel404": ["center"], "TravelHero": ["full", "split", "stack", "trip"], "TravelPerks": ["intro", "strip"], "TravelStatement": ["photo", "plain"], "TravelStory": ["long", "short"], "TravelSteps": ["route", "rows"], "TravelTripFeature": ["featured"], "TravelTrips": ["rail", "cards", "agenda", "timeline", "list"], "TravelPastTrips": ["strip"], "TravelPlaces": ["list", "band", "chapters"], "TravelItinerary": ["days"], "TravelIncluded": ["split"], "TravelRooms": ["tiers", "deposit"], "TravelBeforeYouGo": ["rows"], "TravelFirstDay": ["card"], "TravelGettingThere": ["rows"], "TravelArrival": ["card"], "TravelHosts": ["hosts", "grid"], "TravelPartners": ["band"], "TravelGroup": ["card"], "TravelPostcards": ["wall", "quote", "figures"], "TravelGallery": ["mosaic", "sheet", "carousel"], "TravelCall": ["card", "page"], "TravelAsk": ["form", "card"], "TravelFaq": ["two-column", "accordion"], "TravelBusiness": ["strip"], "TravelLetter": ["band", "inline"], "TravelJournal": ["list", "featured"], "TravelPrep": ["route"], "TravelAlumni": ["card", "tiers"], "TravelGift": ["featured"], "TravelShop": ["grid", "featured"], "TravelClose": ["band", "center"]}
/** The export's page name for each kit slug. */
const PAGE_OF: Record<string, string> = { home: 'Home', trips: 'Trips', trip: 'Trip', about: 'About', 'book-a-call': 'BookACall', 'field-notes': 'FieldNotes', post: 'Post', gallery: 'Gallery', gift: 'Gift', alumni: 'Alumni', ask: 'Contact', 'not-found': '404' }

/** The Trip page's paragraph is drawn by the intro block (its markup is the intro's); the other bracketed lines are not built. */
const STAND_IN: Record<string, string> = { '(one paragraph + key facts)': 'TravelPerks:intro' }

/** The export's blocks of a page as "Type:layout", the layout its default when the list names none. */
const exportBlocks = (page: string) =>
  EXPORT_PAGES[page]
    .map((x) => STAND_IN[x] ?? x)
    .filter((x) => !x.startsWith('('))
    .map((x) => x.replace(/ \(phones\)$/, ''))
    .map((x) => (x.includes(':') ? x : `${x}:${EXPORT_DEFAULT[x]}`))
const kitBlocks = (blocks: { type: string; props?: Record<string, unknown> }[]) => blocks.map((b) => `${b.type}:${(b.props?.variant as string | undefined) ?? EXPORT_DEFAULT[b.type]}`)
const words = (v: unknown) => JSON.stringify(v)

describe('the Travel kit', () => {
  it('has the twelve pages of the export, each in the export\'s block order and layouts', () => {
    const kit = travelKit()
    expect(kit.pages).toHaveLength(12)
    expect(kit.pages.map((p) => PAGE_OF[p.slug]).sort()).toEqual(Object.keys(EXPORT_PAGES).sort())
    for (const p of kit.pages) expect(kitBlocks(p.blocks), p.slug).toEqual(exportBlocks(PAGE_OF[p.slug]))
  })
  it('uses only registered Travel blocks, in a layout the block has', () => {
    for (const p of travelKit().pages)
      for (const b of p.blocks) {
        expect(Object.keys(travelBlocks), b.type).toContain(b.type)
        expect(config.components[b.type], b.type).toBeDefined()
        const v = b.props?.variant as string | undefined
        if (v) expect(EXPORT_VARIANTS[b.type], `${p.slug} ${b.type}`).toContain(v)
      }
  })
  it('is the General kit the registry loads for the theme, and applies as a valid website', async () => {
    const kit = await loadKit('travel-general')
    // The registry adds the sign-up page every General kit carries, after the export's twelve.
    expect({ ...kit!, pages: kit!.pages.slice(0, 12) }).toEqual(travelKit())
    expect(kit!.pages.slice(12).map((p) => p.slug)).toEqual(['join'])
    const r = applyKit({ theme: 'DAWN', pages: [] } as never, kit!, 'replace', (type) => config.components[type]?.defaultProps as Record<string, unknown> | undefined)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.snapshot.theme).toBe('Travel')
    for (const p of kit!.pages) expect(RESERVED_WEBSITE_SLUGS.has(p.slug), p.slug).toBe(false)
  })
  it('keeps every link inside the kit', () => {
    const kit = travelKit()
    const slugs = new Set(kit.pages.map((p) => p.slug))
    const seeded = kit.pages.flatMap((p) => p.blocks.map((b) => ({ ...(config.components[b.type]?.defaultProps as object), ...b.props })))
    // `~/contact` is the site's own Contact page, served beside the kit's.
    for (const [, slug] of words(seeded).matchAll(/"~\/([a-z-]+)"/g)) expect(slugs.has(slug) || slug === 'contact', slug).toBe(true)
  })
  it('drops a switched section, and the page that exists for it, when its function is off', () => {
    const none = travelKit([])
    const types = (kit: ReturnType<typeof travelKit>) => new Set(kit.pages.flatMap((p) => p.blocks.map((b) => b.type)))
    const switched = TRAVEL_FUNCTIONS.filter((f) => f.on === 'switched')
    for (const f of switched) for (const s of f.site) if (!s.includes(':')) expect(types(none).has(s), s).toBe(false)
    expect(none.pages.map((p) => p.slug)).toEqual(['home', 'trips', 'trip', 'about', 'field-notes', 'post', 'gallery', 'ask', 'not-found'])
    // Every section left belongs to no function or to an always-on one.
    for (const p of none.pages)
      for (const b of p.blocks) {
        const fn = travelSectionFunction(b.type, b.props?.variant as string | undefined)
        if (fn) expect(TRAVEL_FUNCTIONS.find((f) => f.id === fn)?.on, `${p.slug} ${b.type}`).toBe('always')
      }
    // The rooms stay without the deposit: only the two-payment layout leaves.
    const rooms = none.pages.find((p) => p.slug === 'trip')!.blocks.find((b) => b.type === 'TravelRooms')
    expect(rooms?.props?.variant).toBeUndefined()
    expect(travelKit().pages.find((p) => p.slug === 'trip')!.blocks.find((b) => b.type === 'TravelRooms')?.props?.variant).toBe('deposit')
  })
  it('turns one switched function on at a time', () => {
    const gift = travelKit(['gift'])
    expect(gift.pages.some((p) => p.slug === 'gift')).toBe(true)
    expect(gift.pages.some((p) => p.slug === 'alumni')).toBe(false)
    expect(gift.pages.flatMap((p) => p.blocks).some((b) => b.type === 'TravelCall')).toBe(false)
  })
  it('types no price, no sample label and none of the words the voice guide bans', () => {
    const copy = words(travelKit())
    expect(copy).not.toMatch(/\$\d/)
    expect(copy).not.toMatch(/sample/i)
    expect(copy).not.toMatch(/\u2014|Midnight|What's On|#5B3FD0/)
    expect(copy).not.toMatch(/\b(yoga|rave|temple|energy|tribe|journey|transform)/i)
  })
})
