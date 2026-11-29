import { NEW_WORLD_KIT_INDEX } from '@/lib/sites/kits/new-world-profile-index'
import { NEW_WORLD_KIT_NICHES, newWorldKit, type NewWorldKitNiche } from '@/lib/sites/kits/new-world-variants'
import { bindSlots } from '@/lib/spaces/content-slots'
import { NEW_WORLD_ALWAYS, NEW_WORLD_FUNCTIONS, NEW_WORLD_NEEDS, newWorldSectionFunction, type NewWorldHas, type NewWorldTool } from '@/lib/sites/new-world-functions'
import { newWorldKitSpotlightContent, type NewWorldSpotlightContent } from '@/lib/spotlight/new-world-kit-content'
import { NEW_WORLD_EMAIL_TIDE, newWorldKitEmail, newWorldKitEmailFrom } from '@/lib/theme/new-world-kit-email'

// THE KIT OVERVIEW MATRIX (BLD-214A; design handoff "Kit Overview", acceptance screen 2 of 6). One row per function, read
// from the one function list (lib/sites/new-world-functions.ts) and the live kits: the website section the kit's own pages
// carry, the Spotlight door the kit's record builds, the Space tab the list names and the email the kit module sends.
// Which functions a kit has off is the kit's own answer (its Home is cut to the functions it turns on), never a drawn set.
// PURE: no React, no Next, no Supabase. The staff page (app/(main)/admin/appearance/kit-overview) only draws what this returns.

/** The twelve functions the acceptance screen draws, in its order. Each id is a row of the live list. */
export const KIT_OVERVIEW_FUNCTIONS = ['booking', 'services', 'reviews', 'posts', 'events', 'shop', 'plans', 'letter', 'gallery', 'team', 'locations', 'forms'] as const

export type KitOverviewRegister = 'night' | 'day'
type Fn = (typeof NEW_WORLD_FUNCTIONS)[number]
type Door = NewWorldSpotlightContent['doors'][number]

const TOOL_LABEL: Record<NewWorldTool, string> = { publish: 'Publish', gather: 'Gather', belong: 'Belong', book: 'Book', learn: 'Learn', sell: 'Sell' }
const NEED_WORD: Record<NewWorldHas, string> = { events: 'dates', products: 'products', plans: 'plans', posts: 'posts', team: 'team members', groups: 'groups' }

export interface KitOverviewRow {
  id: string
  label: string
  /** The Frequency tool behind the function, as the list names it. */
  tool: string
  why: string
  icon: Fn['icon']
  on: boolean
  /** Why the kit has it off: the tool it does not use, or the rows it does not carry. Null on a row that is on. */
  reason: string | null
  /** The website section the kit's own pages draw for it (Home first), with the kit's props. */
  block: { type: string; props: Record<string, unknown> } | null
  /** The Spotlight door the kit's record builds. Booking is the page's main button; a service is its first way in. */
  door: Door | null
  /** The Space page tab the list names. */
  tab: string
  /** The email the kit sends for it, built by the kit email module, or null when the function sends none. */
  email: { type: string; subject: string; html: string } | null
}

export interface KitOverview {
  kit: { niche: NewWorldKitNiche; label: string; name: string }
  register: KitOverviewRegister
  rows: KitOverviewRow[]
  off: number
  /** Functions the live list carries that the acceptance screen does not draw. */
  undrawn: string[]
}

const label = (niche: NewWorldKitNiche) => NEW_WORLD_KIT_INDEX.find((k) => k.niche === niche)?.label ?? niche

/** The functions a kit turns on: the ones its Home keeps a section for (the kit builder cuts Home to them). */
function functionsOn(niche: NewWorldKitNiche): Set<string> {
  const home = newWorldKit(niche).pages.find((p) => p.slug === 'home')
  return new Set((home?.blocks ?? []).map((b) => newWorldSectionFunction(b.type)).filter((id): id is string => !!id))
}

function reason(f: Fn, niche: NewWorldKitNiche): string {
  const kit = newWorldKit(niche)
  if (!kit.tools.includes(f.tool) && !NEW_WORLD_ALWAYS.includes(f.id)) return `${label(niche)} does not use the ${TOOL_LABEL[f.tool]} tool.`
  const need = NEW_WORLD_NEEDS[f.id]
  return need ? `${label(niche)} carries no ${NEED_WORD[need]}.` : `${label(niche)} does not turn this on.`
}

function door(f: Fn, c: NewWorldSpotlightContent): Door | null {
  if (f.id === 'booking') return { id: 'booking', key: f.tool, icon: f.icon, title: c.cta.label, meta: `${c.featured.title} · ${c.featured.meta}`, href: c.cta.href }
  if (f.id === 'services') return c.doors.find((d) => d.id.startsWith('offer-')) ?? null
  return c.doors.find((d) => d.id === f.id) ?? null
}

/** The kits the screen can show, in the kit index's order, with how many of the twelve each has off. */
export function kitOverviewKits(): { niche: NewWorldKitNiche; label: string; off: number }[] {
  return NEW_WORLD_KIT_NICHES.map((niche) => { const on = functionsOn(niche); return { niche, label: label(niche), off: KIT_OVERVIEW_FUNCTIONS.filter((id) => !on.has(id)).length } })
}

/** The screen's two states: the first kit with every function on, and the first with some off. Null when no kit fits. */
export function kitOverviewPresets(): { allOn: NewWorldKitNiche | null; someOff: NewWorldKitNiche | null } {
  const kits = kitOverviewKits()
  return { allOn: kits.find((k) => k.off === 0)?.niche ?? null, someOff: kits.find((k) => k.niche === 'hosts' && k.off > 0)?.niche ?? kits.find((k) => k.off > 0)?.niche ?? null }
}

export const isKitOverviewNiche = (v: unknown): v is NewWorldKitNiche => typeof v === 'string' && (NEW_WORLD_KIT_NICHES as readonly string[]).includes(v)

export function newWorldKitOverview(niche: NewWorldKitNiche, register: KitOverviewRegister = 'night'): KitOverview {
  const kit = newWorldKit(niche)
  const on = functionsOn(niche)
  const content = newWorldKitSpotlightContent(niche)
  const mail = newWorldKitEmailFrom(content)
  // Home first, then the kit's other pages: a function's section on Home is the one a visitor meets first.
  const blocks = [...kit.pages].sort((a, b) => Number(b.slug === 'home') - Number(a.slug === 'home')).flatMap((p) => p.blocks)
  const rows = KIT_OVERVIEW_FUNCTIONS.map((id): KitOverviewRow => {
    const f = NEW_WORLD_FUNCTIONS.find((x) => x.id === id)!
    const base = { id: f.id, label: f.label, tool: TOOL_LABEL[f.tool], why: f.why, icon: f.icon, tab: f.space }
    if (!on.has(f.id)) return { ...base, on: false, reason: reason(f, niche), block: null, door: null, email: null }
    const b = blocks.find((x) => f.site.includes(x.type))
    const sent = f.email
      ? newWorldKitEmail(f.email, { ...mail.brand, accent: NEW_WORLD_EMAIL_TIDE, register, siteUrl: 'https://example.com', siteLabel: 'example.com', unsubscribeUrl: 'https://example.com/unsubscribe' }, mail.facts)
      : null
    return {
      ...base, on: true, reason: null,
      // The kit's sample words stand in for the owner's own (a new Space has filled no slot yet).
      block: b ? { type: b.type, props: bindSlots({ ...(b.props ?? {}) }, {}) } : null,
      door: door(f, content),
      email: sent && f.email ? { type: f.email, subject: sent.subject, html: sent.html } : null,
    }
  })
  return {
    kit: { niche, label: label(niche), name: content.name },
    register,
    rows,
    off: rows.filter((r) => !r.on).length,
    undrawn: NEW_WORLD_FUNCTIONS.filter((f) => !(KIT_OVERVIEW_FUNCTIONS as readonly string[]).includes(f.id)).map((f) => f.label),
  }
}
