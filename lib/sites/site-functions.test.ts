import { describe, expect, it } from 'vitest'
import { ROLES, type RoleId } from '@/lib/blocks/roles/roles'
import {
  SITE_ALWAYS, SITE_FUNCTIONS, SITE_TOOLS, SITE_UNOWNED_SECTIONS, TRAVEL_AS_SITE, cutPageToFunctions, sectionVariant, siteFunction,
  siteFunctionsFor, siteHasFrom, siteSectionFunction, spaceSiteHas,
} from './site-functions'
import { NEW_WORLD_ALWAYS, NEW_WORLD_FUNCTIONS, NEW_WORLD_NEEDS, newWorldFunctionsFor, newWorldSectionFunction } from './new-world-functions'
import { TRAVEL_FUNCTIONS, travelSectionFunction } from './travel-functions'

// LIVE-4934: the theme-neutral function map every kit's starter pages read.

describe('the site function map', () => {
  it('has one row per id, a known tool on each, and never lists a section twice', () => {
    expect(new Set(SITE_FUNCTIONS.map((f) => f.id)).size).toBe(SITE_FUNCTIONS.length)
    for (const f of SITE_FUNCTIONS) expect(SITE_TOOLS, f.id).toContain(f.tool)
    const sections = SITE_FUNCTIONS.flatMap((f) => f.sections)
    expect(new Set(sections).size).toBe(sections.length)
    for (const s of SITE_UNOWNED_SECTIONS) expect(sections).not.toContain(s)
  })

  it('carries the New World set plus give', () => {
    const ids = SITE_FUNCTIONS.map((f) => f.id)
    for (const f of NEW_WORLD_FUNCTIONS) expect(ids).toContain(f.id)
    expect(siteFunction('give')).toMatchObject({ needs: null, sections: ['RoleGive'] })
  })

  it('is where New World reads its tools, needs, always-on list and sections, unchanged', () => {
    expect(NEW_WORLD_ALWAYS).toEqual(['reviews', 'team', 'locations', 'forms', 'letter', 'gallery', 'posts', 'circles', 'firstnight'])
    expect(NEW_WORLD_ALWAYS).toBe(SITE_ALWAYS)
    expect(NEW_WORLD_NEEDS).toEqual({ posts: 'posts', team: 'team', events: 'events', shop: 'products', plans: 'plans', circles: 'groups', firstnight: 'groups' })
    expect(Object.fromEntries(NEW_WORLD_FUNCTIONS.map((f) => [f.id, [f.tool, ...f.site]]))).toEqual({
      booking: ['book', 'NewWorldOpenings', 'NewWorldBook'], services: ['book', 'NewWorldOffers', 'NewWorldWayRows'], reviews: ['publish', 'NewWorldReviews'],
      posts: ['publish', 'NewWorldPosts'], events: ['gather', 'NewWorldCalendar'], shop: ['sell', 'NewWorldShop'], circles: ['belong', 'NewWorldGroups'],
      firstnight: ['belong', 'NewWorldFirstVisit'], plans: ['belong', 'NewWorldPlans'], letter: ['publish', 'NewWorldLetter'], gallery: ['publish', 'NewWorldGallery'],
      team: ['publish', 'NewWorldTeam'], locations: ['publish', 'NewWorldWhere'], forms: ['book', 'NewWorldAsk'],
    })
    for (const f of NEW_WORLD_FUNCTIONS) for (const s of f.site) { expect(newWorldSectionFunction(s)).toBe(f.id); expect(siteSectionFunction(s)).toBe(f.id) }
    // New World's resolver still answers for New World blocks only.
    expect(newWorldSectionFunction('RoleShop')).toBeUndefined()
    expect(siteSectionFunction('RoleShop')).toBe('shop')
    const has = (h: string) => h === 'team' || h === 'products'
    expect(newWorldFunctionsFor(['sell'], has).map((f) => f.id)).toEqual(['reviews', 'shop', 'letter', 'gallery', 'team', 'locations', 'forms'])
  })

  it('reads every Travel row: a twin of a neutral function joins it, the rest stay Travel functions with the same needs', () => {
    for (const t of TRAVEL_FUNCTIONS) {
      const id = TRAVEL_AS_SITE[t.id] ?? t.id
      expect(siteFunction(id)?.needs, t.id).toBe(t.needs)
      for (const entry of t.site) {
        const [type, variant] = entry.split(':')
        expect(siteSectionFunction(type!, variant), entry).toBe(id)
        expect(travelSectionFunction(type!, variant), entry).toBe(t.id)
      }
    }
    expect(siteSectionFunction('TravelRooms', 'tiers')).toBe('rooms')
    expect(siteSectionFunction('TravelRooms', 'deposit')).toBe('deposit')
    expect(siteSectionFunction('TravelHosts')).toBe('team')
    expect(siteSectionFunction('TravelHero')).toBeUndefined()
  })

  it('maps each any-theme role to its function, and the legacy blocks each role stands in for to the same one', () => {
    const ROLE_FUNCTION: Partial<Record<RoleId, string>> = {
      booking: 'booking', offerings: 'services', proof: 'reviews', library: 'posts', gatherings: 'events', shop: 'shop', membership: 'plans',
      letter: 'letter', gallery: 'gallery', people: 'team', locations: 'locations', contact: 'forms', give: 'give',
    }
    // Founders are the owner (never on the team list); FeatureGrid is a static grid unless it names a live source.
    const NOT_THE_ROLES: ReadonlySet<string> = new Set(['NetworkFounder', 'DesignerFounder', 'FeatureGrid'])
    for (const id of Object.keys(ROLES) as RoleId[]) {
      const fn = ROLE_FUNCTION[id]
      expect(siteSectionFunction(ROLES[id].type), id).toBe(fn)
      if (!fn) continue
      for (const legacy of ROLES[id].replaces) {
        if (NOT_THE_ROLES.has(legacy)) continue
        const m = legacy.match(/^(\w+)\((\w+)\)$/)
        expect(m ? siteSectionFunction(m[1]!, m[2]) : siteSectionFunction(legacy), legacy).toBe(fn)
      }
    }
    expect(siteSectionFunction('RolePeople', 'grid')).toBe('team')
    expect(siteSectionFunction('RolePeople', 'founder')).toBeUndefined()
    expect(siteSectionFunction('DesignerFounder')).toBeUndefined()
    expect(siteSectionFunction('RoleHero')).toBeUndefined()
    expect(siteSectionFunction('RoleFaq')).toBeUndefined()
  })

  it('reads a FeatureGrid by the live source it names', () => {
    expect(siteSectionFunction('FeatureGrid')).toBeUndefined()
    expect(siteSectionFunction('FeatureGrid', sectionVariant({ type: 'FeatureGrid', props: { source: 'events' } }))).toBe('events')
    expect(siteSectionFunction('FeatureGrid', sectionVariant({ type: 'FeatureGrid', props: { source: 'memberships' } }))).toBe('plans')
    expect(sectionVariant({ type: 'X', props: { variant: 'deposit', source: 'events' } })).toBe('deposit')
  })

  it('siteFunctionsFor turns on the tools plus the always-on ones, less any whose rows are missing', () => {
    expect(siteFunctionsFor([], () => false).map((f) => f.id)).toEqual(['reviews', 'letter', 'gallery', 'locations', 'forms'])
    const all = siteFunctionsFor(SITE_TOOLS, () => true)
    expect(all).toHaveLength(SITE_FUNCTIONS.length)
    expect(siteFunctionsFor(['sell'], (h) => h !== 'products').map((f) => f.id)).toContain('give')
    expect(siteFunctionsFor(['sell'], (h) => h !== 'products').map((f) => f.id)).not.toContain('shop')
  })
})

describe('cutPageToFunctions', () => {
  const page = [
    { type: 'RoleHero', props: { title: 'Hi' } },
    { type: 'RoleShop', props: { index: '01' } },
    { type: 'RoleMembership', props: { index: '02' } },
    { type: 'RoleFaq', props: { index: '03' } },
  ]
  it('drops a function that is off, keeps sections tied to none and renumbers', () => {
    expect(cutPageToFunctions(page, ['plans'])).toEqual([
      { type: 'RoleHero', props: { title: 'Hi' } }, { type: 'RoleMembership', props: { index: '01' } }, { type: 'RoleFaq', props: { index: '02' } },
    ])
    expect(cutPageToFunctions(page, new Set(['shop', 'plans']))).toEqual(page)
  })
  it('keeps the first section of a page that would end up empty', () => {
    expect(cutPageToFunctions([{ type: 'RoleShop' }, { type: 'RolePeople' }], [])).toEqual([{ type: 'RoleShop' }])
    expect(cutPageToFunctions([], [])).toEqual([])
  })
})

describe('what a Space carries', () => {
  it('counts a row kind it could not tell as present', () => {
    const has = siteHasFrom({ products: false, team: true })
    expect([has('products'), has('team'), has('plans'), has('depositTier')]).toEqual([false, true, true, true])
  })
  it('reads the rows the editor already holds', () => {
    expect(spaceSiteHas({})).toEqual({ events: false, groups: false, team: false, programs: false, posts: false })
    expect(spaceSiteHas({ events: [1], community: [1], team: [1], practices: { practices: [], journeys: [1] }, booking: { enabled: false }, products: [], plans: [1] }))
      .toEqual({ events: true, groups: true, team: true, programs: true, posts: true, booking: false, products: false, plans: true })
    expect(spaceSiteHas({ journal: [1] }).posts).toBe(true)
  })
})
