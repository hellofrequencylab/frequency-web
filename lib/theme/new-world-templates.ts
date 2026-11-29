// NEW WORLD TEMPLATES (BLD-214F; the acceptance handoff's Templates screen, "One record, four surfaces"). PURE.
// For one of the seven live kits, the rows each surface really draws for the three functions the screen names (Services,
// What's Happening and Shop), each read from the code that feeds that surface, never from the handoff's sample Space:
//   Spotlight     lib/spotlight/new-world-kit-content.ts (the offer doors and the open times the layouts draw);
//   Website home  lib/sites/kits/new-world-variants.ts (the kit's Home blocks, slot tokens resolved to the kit's words);
//   Space page    lib/sites/new-world-functions.ts (the tab each function opens; the rows are the Space's own records);
//   Email         lib/theme/new-world-kit-email.ts (the email each function sends, fed by newWorldKitEmailFrom).
// A function the kit has off, or the one the viewer switches off, is gone from all four with no gap. A row matches when its
// title shows on every other surface that lists rows for that function: the same rule as Conformance check 9, where a price
// the website leaves for the owner to set cannot disagree. Nothing here is a measurement; every string is the kit's sample.

import { NEW_WORLD_KIT_INDEX } from '@/lib/sites/kits/new-world-profile-index'
import { newWorldKit, NEW_WORLD_KIT_NICHES, type NewWorldKitNiche } from '@/lib/sites/kits/new-world-variants'
import { NEW_WORLD_FUNCTIONS, newWorldSectionFunction } from '@/lib/sites/new-world-functions'
import { bindSlots } from '@/lib/spaces/content-slots'
import { newWorldKitSpotlightContent } from '@/lib/spotlight/new-world-kit-content'
import { newWorldKitEmailFrom, newWorldKitEmailRows } from '@/lib/theme/new-world-kit-email'

export const NEW_WORLD_TEMPLATE_FUNCTIONS = ['services', 'events', 'shop'] as const
export type NewWorldTemplateFunction = (typeof NEW_WORLD_TEMPLATE_FUNCTIONS)[number]
export const NEW_WORLD_TEMPLATE_SURFACES = ['spotlight', 'space', 'site', 'email'] as const
export type NewWorldTemplateSurface = (typeof NEW_WORLD_TEMPLATE_SURFACES)[number]

export interface NewWorldTemplateRow {
  /** Title, left. */
  t: string
  /** "price · time" (or what the surface carries in its place), right. */
  pm: string
  /** True when every other surface that lists rows for this function carries the same title. */
  shared: boolean
}

export interface NewWorldTemplateSection {
  id: NewWorldTemplateFunction
  label: string
  /** The Spotlight door's words, the Space tab and the email this function sends (its subject, as the email module builds it). */
  door: string
  tab: string
  email: { type: string; subject: string } | null
  icon: string
  /** The rows each surface draws, or null when that surface draws no section for the function. */
  rows: Record<NewWorldTemplateSurface, NewWorldTemplateRow[] | null>
}

export interface NewWorldTemplates {
  kit: NewWorldKitNiche
  kitLabel: string
  name: string
  hero: { title: string; em: string }
  cta: string
  /** The three functions, in record order, that this kit turns on, less the one switched off. */
  sections: NewWorldTemplateSection[]
  /** Of the three, the ones the kit itself has off (gone everywhere before any switch). */
  kitOff: NewWorldTemplateFunction[]
  off: NewWorldTemplateFunction | null
}

const isKit = (k: string | undefined): k is NewWorldKitNiche => !!k && (NEW_WORLD_KIT_NICHES as readonly string[]).includes(k)
const isFn = (f: string | undefined): f is NewWorldTemplateFunction => !!f && (NEW_WORLD_TEMPLATE_FUNCTIONS as readonly string[]).includes(f)
const row = (t: string, pm: string) => ({ t: t.trim(), pm: pm.trim(), shared: false })
type Raw = Record<string, unknown>
const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** The Templates screen for one kit. An unknown kit falls back to the General one; an unknown `off` switches nothing off. */
export function newWorldTemplates(kitId?: string, offId?: string): NewWorldTemplates {
  const kit: NewWorldKitNiche = isKit(kitId) ? kitId : 'general'
  const off = isFn(offId) ? offId : null
  const content = newWorldKitSpotlightContent(kit)
  const home = bindSlots(newWorldKit(kit).pages.find((p) => p.slug === 'home')!.blocks, {})
  const block = (type: string) => home.find((b) => b.type === type)
  const on = new Set(home.map((b) => newWorldSectionFunction(b.type)).filter(Boolean))
  const doors = new Set(content.doors.map((d) => d.id))
  const { brand, facts } = newWorldKitEmailFrom(content)

  const site = (type: string, map: (r: Raw) => NewWorldTemplateRow): NewWorldTemplateRow[] | null => {
    const b = block(type)
    return b ? ((b.props?.rows ?? []) as Raw[]).map(map) : null
  }
  const spotlight: Record<NewWorldTemplateFunction, NewWorldTemplateRow[] | null> = {
    services: content.offers.length ? content.doors.filter((d) => d.id.startsWith('offer-')).map((d) => row(d.title, d.meta)) : null,
    events: doors.has('events') ? content.openings.map((o) => row(o.title, `${o.mon} ${Number(o.day)} · ${o.time}`)) : null,
    shop: doors.has('shop') ? [] : null,
  }
  const website: Record<NewWorldTemplateFunction, NewWorldTemplateRow[] | null> = {
    services: site('NewWorldOffers', (r) => row(str(r.name), [str(r.price), str(r.meta)].filter((x) => x.trim()).join(' · '))),
    events: site('NewWorldCalendar', (r) => row(str(r.title), str(r.time) || `${str(r.mon)} ${str(r.day)}`)),
    shop: site('NewWorldShop', (r) => row(str(r.name), [str(r.price), str(r.meta)].filter((x) => x.trim()).join(' · '))),
  }

  const kitOff = NEW_WORLD_TEMPLATE_FUNCTIONS.filter((id) => !on.has(id))
  const sections = NEW_WORLD_TEMPLATE_FUNCTIONS.filter((id) => id !== off && (on.has(id) || spotlight[id])).map((id): NewWorldTemplateSection => {
    const f = NEW_WORLD_FUNCTIONS.find((x) => x.id === id)!
    const live = on.has(id)
    const email = live && f.email ? newWorldKitEmailRows(f.email, brand, facts) : null
    const rows: NewWorldTemplateSection['rows'] = {
      spotlight: spotlight[id],
      // The Space page lists the Space's own records under the tab; a kit writes none there.
      space: live ? [] : null,
      site: website[id],
      email: email ? email.rows.map((r) => row(r.title, r.sub)) : null,
    }
    const listing = NEW_WORLD_TEMPLATE_SURFACES.filter((s) => rows[s]?.length)
    for (const s of listing) {
      for (const r of rows[s]!) r.shared = listing.every((o) => o === s || rows[o]!.some((x) => x.t === r.t))
      if (listing.length < 2) for (const r of rows[s]!) r.shared = false
    }
    return { id, label: f.label, door: f.door, tab: f.space, icon: f.icon, email: email && f.email ? { type: f.email, subject: email.subject } : null, rows }
  })

  return {
    kit,
    kitLabel: NEW_WORLD_KIT_INDEX.find((k) => k.niche === kit)?.label ?? kit,
    name: content.name,
    hero: { title: content.hero.title, em: content.hero.em },
    cta: content.cta.label,
    sections,
    kitOff,
    off,
  }
}
