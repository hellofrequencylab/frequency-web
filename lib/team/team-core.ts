// THE TEAM BOARD, the pure half (owner 2026-12-13: "Create Team under Projects and make it the dashboard for
// our staff, volunteers, and collaborators ... Each profile will tie in with the primary CRM, but show on this
// console when tagged or sorted as such"). No IO, safe on the client and the server.
//
// WHO IS ON THE TEAM: a person is on it when they carry the governed `team` member tag (lib/traits/registry.ts,
// a member_tags row). The tag's context holds their group (operations, crew, collaborator) and their position
// (free text, with the Governance seats offered as suggestions). Nothing new is stored: the person stays one
// CRM record, their to-dos are crm_tasks, their projects are space_plans (owner or collaborator), and their
// connections are the Spaces they help run, the /build library roles they hold, and the teammates they share
// projects with. This file shapes those reads into the board the page draws.

import { isProjectOverdue, projectDay, projectStatus } from '@/lib/calendar/project-status'
import { aspectScore } from '@/lib/astrology/synastry'
import { SIGN_INFO, signCompatibility, sunSign, type ZodiacSign } from '@/lib/astrology/signs'
import type { ChartBody, NatalChart } from '@/lib/astrology/chart-data'
import type { BirthSky } from '@/lib/astrology/sky-data'
import { personalityMatch, personalityReading } from '@/lib/astrology/personality'
import { workTogether } from '@/lib/astrology/work-together'

export const TEAM_TAG = 'team'

// The three circles of the Team, in the order the board draws them (owner 2026-12-16: "an operational map of
// everyone energetically. Operations up front ... with Crew and Collaborators after").
export const TEAM_GROUPS = [
  { key: 'operations', label: 'Operations', one: 'Operations', blurb: 'Core team: owners and staff' },
  { key: 'crew', label: 'Crew', one: 'Crew', blurb: 'Our volunteer leaders' },
  { key: 'collaborator', label: 'Collaborators', one: 'Collaborator', blurb: 'People we work with outside Operations and Crew' },
] as const
export type TeamGroup = (typeof TEAM_GROUPS)[number]['key']

/** Group keys written before the 2026-12-16 rename, read as their new group. */
const LEGACY_GROUP: Record<string, TeamGroup> = { staff: 'operations', volunteer: 'crew' }

/** Positions offered as you type, from the Governance org chart (/build/governance). Any text is allowed. */
export const POSITION_SUGGESTIONS = ['Founder', 'Janitor', 'COO', "Women's Council", 'Steward', 'Anchor', 'Connector', 'Keeper'] as const

const POSITION_MAX = 60

/** A tag context read back as a group and a position. Anything unreadable is a collaborator with no position.
 *  The old keys (staff, volunteer) still read, as Operations and Crew. */
export function readTeamContext(ctx: unknown): { group: TeamGroup; position: string } {
  const c = ctx && typeof ctx === 'object' ? (ctx as Record<string, unknown>) : {}
  const raw = typeof c.group === 'string' ? (LEGACY_GROUP[c.group] ?? c.group) : null
  const group = TEAM_GROUPS.some((g) => g.key === raw) ? (raw as TeamGroup) : 'collaborator'
  const position = typeof c.position === 'string' ? c.position.trim().slice(0, POSITION_MAX) : ''
  return { group, position }
}

export function groupLabel(group: TeamGroup, plural = false): string {
  const g = TEAM_GROUPS.find((x) => x.key === group)!
  return plural ? g.label : g.one
}

// ── Team chemistry (owner 2026-12-13: "I don't want romantic matching for the Team tab. We do want as much
// astrological and human design matching as we can get") ──
// Work synastry over the stored date-only natal charts (lib/astrology, ADR-1138), with the romance pairs left
// out on purpose: no Venus or Mars. Sun and Moon (who they are, how they feel), Mercury (how they talk and
// think), Jupiter (how they grow) and Saturn (how they commit). Only members who opted into astrology on their
// own match settings are read. A member with a birth date but no stored chart falls back to their Sun signs.
// Human Design joins here once it lands in lib (its own thread); `humanDesign` is the slot it fills.

const WORK_PAIRS: [ChartBody, ChartBody, number, string][] = [
  ['sun', 'sun', 0.2, 'your Suns sit at an easy angle'],
  ['moon', 'moon', 0.15, 'your Moons sit at an easy angle'],
  ['sun', 'moon', 0.075, 'Sun and Moon line up across your charts'],
  ['moon', 'sun', 0.075, 'Sun and Moon line up across your charts'],
  ['mercury', 'mercury', 0.25, 'your Mercuries talk easily'],
  ['jupiter', 'jupiter', 0.1, 'your Jupiters grow the same way'],
  ['saturn', 'saturn', 0.15, 'your Saturns commit the same way'],
]

export type TeamAstro = { chart: NatalChart | null; sun: ZodiacSign | null; sky: BirthSky | null; birthDate: string | null }
type TeamMatchBand = 'natural fit' | 'good balance' | 'growth pair'
type TeamChemistry = {
  score: number
  reason: string
  basis: 'sky' | 'chart' | 'sun'
  /** Set on the full-sky path (personalityMatch, LIVE-3702): astrology, Human Design and the Chinese year. */
  band: TeamMatchBand | null
  strengths: string[]
  watch: string[]
}

/** One person's readable astrology: the full birth sky when stored (LIVE-3701), else the date-only chart, else
 *  a Sun sign from the birth date. */
export function teamAstro(chart: NatalChart | null, birthDate: string | null, sky: BirthSky | null = null): TeamAstro | null {
  if (sky && birthDate) return { chart, sun: chart?.bodies.sun.sign ?? sunSign(birthDate), sky, birthDate }
  if (chart) return { chart, sun: chart.bodies.sun.sign, sky: null, birthDate }
  const sun = sunSign(birthDate)
  return sun ? { chart: null, sun, sky: null, birthDate } : null
}

/**
 * Work chemistry between two teammates. Symmetric, in [0,1]. When both have a full birth sky this is the one
 * matcher, personalityMatch (lib/astrology/personality.ts): synastry without Venus or Mars, North Node
 * contacts, Human Design channels and types, and the Chinese year. Older date-only rows fall back to the
 * WORK_PAIRS synastry, then to Sun signs. Null without data.
 */
export function teamChemistry(a: TeamAstro | null, b: TeamAstro | null): TeamChemistry | null {
  if (!a || !b) return null
  if (a.sky && a.birthDate && b.sky && b.birthDate) {
    const m = personalityMatch({ sky: a.sky, birthDate: a.birthDate }, { sky: b.sky, birthDate: b.birthDate })
    if (m) return { score: m.score, reason: plainLine(m.headline), basis: 'sky', band: m.band, strengths: m.strengths.map(plainLine), watch: m.watch.map(plainLine) }
  }
  const plain = { band: null, strengths: [], watch: [] }
  if (a.chart && b.chart) {
    let score = 0
    let best = { s: 0, reason: '' }
    for (const [ba, bb, w, reason] of WORK_PAIRS) {
      const sc = aspectScore(a.chart.bodies[ba].lon, b.chart.bodies[bb].lon)
      score += w * sc
      if (sc > best.s) best = { s: sc, reason }
    }
    return { score: Math.max(0, Math.min(1, score)), reason: plainLine(best.s >= 0.6 ? best.reason : 'a mix that stretches you both'), basis: 'chart', ...plain }
  }
  if (a.sun && b.sun) {
    const c = signCompatibility(a.sun, b.sun)
    return { score: c.score, reason: plainLine(c.reason === 'a spicier elemental mix' ? 'a mix that stretches you both' : c.reason), basis: 'sun', ...plain }
  }
  return null
}

/**
 * A match line as a person reads it (owner 2026-12-14 audit): a capital first letter, and no bare channel-number
 * lists like "(3-60, 20-57)", which mean nothing on a card. The pair page names each channel by its gift.
 */
export function plainLine(text: string): string {
  const t = text.replace(/\s*\((?:\d{1,2}-\d{1,2}(?:,\s*)?)+\)/g, '').replace(/\s+,/g, ',').trim()
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t
}

/** A work-match score as a person reads it: out of 100. */
export const matchScore = (score: number) => Math.round(Math.max(0, Math.min(1, score)) * 100)

const PAIR_SYSTEMS = [
  { key: 'western', title: 'Astrology', blurb: 'Sun, Moon, Mercury, Jupiter, Saturn, the angles and the North Node, read across both charts. Never Venus or Mars.' },
  { key: 'human-design', title: 'Human Design', blurb: 'Channels you complete for each other, and how your types and authorities meet.' },
  { key: 'chinese', title: 'Chinese year', blurb: 'How your animals and elements meet.' },
] as const

/** The Work match page for one pair. Ids may be a contact id behind PENDING_PREFIX, so each is encoded. */
/** A teammate's deep page. */
export const teamPersonHref = (id: string) => `/admin/team/person/${encodeURIComponent(id)}`

export const teamPairHref = (a: string, b: string) => `/admin/team/match/${encodeURIComponent(a)}/${encodeURIComponent(b)}`

type TeamPairDetail = {
  score: number
  band: TeamMatchBand
  headline: string
  /** Every note, by system, strongest first. Only systems both people have. */
  systems: { key: string; title: string; blurb: string; strengths: string[]; watch: string[] }[]
}

/**
 * The whole match for one pair, for the pair page: the same matcher as the card (personalityMatch), with every
 * note kept and grouped by system instead of the card's top few. Null unless both people have a birth sky. PURE.
 */
export function teamPairDetail(a: TeamAstro | null, b: TeamAstro | null): TeamPairDetail | null {
  if (!a?.sky || !a.birthDate || !b?.sky || !b.birthDate) return null
  const pa = { sky: a.sky, birthDate: a.birthDate }
  const pb = { sky: b.sky, birthDate: b.birthDate }
  const m = personalityMatch(pa, pb)
  const w = workTogether(pa, pb)
  if (!m || !w) return null
  const systems = PAIR_SYSTEMS.filter((s) => w.systems.includes(s.key)).map((s) => {
    const notes = w.notes.filter((n) => n.system === s.key)
    return {
      ...s,
      strengths: notes.filter((n) => n.kind === 'strength').map((n) => plainLine(n.text)),
      watch: notes.filter((n) => n.kind === 'friction').map((n) => plainLine(n.text)),
    }
  })
  return { score: m.score, band: m.band, headline: plainLine(m.headline), systems }
}

/** "Leo Sun, Pisces Moon, Virgo Rising" for a card, from the full sky; else the date-only line. */
function astroLine(a: TeamAstro | null): string | null {
  if (a?.sky && a.birthDate) {
    const r = personalityReading(a.sky, a.birthDate)
    if (r) return r.bigThree
  }
  if (!a?.sun) return null
  const sun = `${SIGN_INFO[a.sun].symbol} ${SIGN_INFO[a.sun].label} Sun`
  if (!a.chart) return sun
  const moon = a.chart.bodies.moon.sign
  return `${sun}, ${SIGN_INFO[moon].label} Moon, ${SIGN_INFO[a.chart.bodies.mercury.sign].label} Mercury`
}

/** "Projector 2/4, Splenic authority" once a birth time is shared; null before. */
function hdLine(a: TeamAstro | null): string | null {
  if (!a?.sky || !a.birthDate) return null
  const hd = personalityReading(a.sky, a.birthDate)?.humanDesign
  return hd ? `${hd.type} ${hd.profile}, ${hd.authority} authority` : null
}

// ── Inputs (rows as the server read them) ──

export type TeamPersonRow = { id: string; name: string; handle: string | null; avatarUrl: string | null; lastSeenAt: string | null }
export type TeamTaskRow = {
  id: string
  title: string
  dueAt: string | null
  assigneeId: string
  planId: string | null
  spaceSlug: string | null
  /** The to-do belongs to a sales Deal (a client project): counted apart, never in the Team's work. */
  onDeal?: boolean
}
/** Projects of this kind are sales Deals (People & Messages), not the team's work (owner 2026-12-14 audit). */
export const DEAL_KIND = 'client'
export type TeamPlanRow = {
  id: string
  title: string
  status: string | null
  dueOn: string | null
  kind: string
  spaceSlug: string | null
  ownerId: string | null
  memberIds: readonly string[]
}
export type TeamSpaceRow = { profileId: string; name: string; slug: string; role: string }
export type TeamRoleRow = { profileId: string; role: string }

// ── The board ──

type TeamTodo = { id: string; title: string; dueDay: string | null; overdue: boolean; href: string | null }
type TeamProject = { id: string; title: string; dueDay: string | null; overdue: boolean; owner: boolean; href: string | null }
/** A teammate with no account yet is their CRM contact; their card id is this prefix plus the contact id. */
export const PENDING_PREFIX = 'contact:'
const pendingContactId = (id: string) => (id.startsWith(PENDING_PREFIX) ? id.slice(PENDING_PREFIX.length) : null)

export type TeamCard = {
  id: string
  /** No account yet: the card is their CRM contact until they sign up with that email. */
  pending: boolean
  name: string
  handle: string | null
  avatarUrl: string | null
  lastSeenAt: string | null
  group: TeamGroup
  position: string
  crmHref: string
  todos: { open: number; overdue: number; next: TeamTodo[] }
  /** `ids` holds every active project, so a filtered view can count projects without double counting shared ones. */
  projects: { open: number; overdue: number; list: TeamProject[]; ids?: string[] }
  /** Sales Deals they own and the to-dos on them, kept out of the counts above. */
  deals: { open: number; todos: number }
  spaces: { name: string; slug: string; role: string }[]
  libraryRoles: string[]
  worksWith: { id: string; name: string }[]
  /** Sun, Moon and Mercury line, when the member shared their birth date and opted into astrology. */
  astro: string | null
  /** Best-fit teammates by work chemistry, strongest first. */
  chemistry: { id: string; name: string; score: number; reason: string; band: TeamMatchBand | null }[]
  /** Human Design type, profile and authority, when the member shared a birth time. */
  humanDesign: string | null
}
type TeamPair = { a: string; b: string; aName: string; bName: string; score: number; reason: string; band: TeamMatchBand | null; strengths: string[]; watch: string[] }
export type TeamBoard = {
  cards: TeamCard[]
  /** Every teammate pair with data, strongest first. */
  pairs: TeamPair[]
  totals: { people: number; openTodos: number; overdueTodos: number; openProjects: number; byGroup: Record<TeamGroup, number> }
}

const SHOW_TODOS = 4
const SHOW_PROJECTS = 4

const planHref = (slug: string | null, id: string) => (slug ? `/spaces/${slug}/settings/plans?plan=${id}` : null)

/** Sort key for a due day: undated last. */
const dueKey = (day: string | null) => day ?? '9999-12-31'

export function buildTeamBoard(input: {
  tags: readonly { profileId: string; context: unknown }[]
  people: readonly TeamPersonRow[]
  tasks: readonly TeamTaskRow[]
  plans: readonly TeamPlanRow[]
  spaces: readonly TeamSpaceRow[]
  roles: readonly TeamRoleRow[]
  /** Opted-in astrology per profile id. */
  astro?: ReadonlyMap<string, TeamAstro>
  /** YYYY-MM-DD in the home time zone. */
  today: string
}): TeamBoard {
  const astro = input.astro ?? new Map<string, TeamAstro>()
  const people = new Map(input.people.map((p) => [p.id, p]))
  const onTeam = new Set(input.tags.map((t) => t.profileId).filter((id) => people.has(id)))
  const nameOf = (id: string) => people.get(id)?.name ?? 'Someone'
  const livePlans = input.plans.filter((p) => projectStatus(p.status) === 'active' && p.kind !== DEAL_KIND)
  const liveDeals = input.plans.filter((p) => projectStatus(p.status) === 'active' && p.kind === DEAL_KIND)

  const cards: TeamCard[] = input.tags.flatMap((tag) => {
    const person = people.get(tag.profileId)
    if (!person) return []
    const { group, position } = readTeamContext(tag.context)

    const todos = input.tasks
      .filter((t) => t.assigneeId === person.id && !t.onDeal)
      .map((t): TeamTodo => {
        const dueDay = projectDay(t.dueAt)
        return { id: t.id, title: t.title, dueDay, overdue: !!dueDay && dueDay < input.today, href: t.planId ? planHref(t.spaceSlug, t.planId) : null }
      })
      .sort((a, b) => dueKey(a.dueDay).localeCompare(dueKey(b.dueDay)))

    const mine = livePlans.filter((p) => p.ownerId === person.id || p.memberIds.includes(person.id))
    const projects = mine
      .map((p): TeamProject => ({
        id: p.id,
        title: p.title,
        dueDay: projectDay(p.dueOn),
        overdue: isProjectOverdue({ dueOn: p.dueOn, status: p.status }, input.today),
        owner: p.ownerId === person.id,
        href: planHref(p.spaceSlug, p.id),
      }))
      .sort((a, b) => Number(b.overdue) - Number(a.overdue) || dueKey(a.dueDay).localeCompare(dueKey(b.dueDay)))

    // Teammates who share a live project with this person, most shared first.
    const shared = new Map<string, number>()
    for (const p of mine) {
      for (const other of [p.ownerId, ...p.memberIds]) {
        if (other && other !== person.id && onTeam.has(other)) shared.set(other, (shared.get(other) ?? 0) + 1)
      }
    }

    const contactId = pendingContactId(person.id)
    return [{
      id: person.id,
      pending: contactId !== null,
      name: person.name,
      handle: person.handle,
      avatarUrl: person.avatarUrl,
      lastSeenAt: person.lastSeenAt,
      group,
      position,
      crmHref: contactId ? `/admin/crm/contacts/${contactId}` : `/admin/crm?member=${person.id}`,
      todos: { open: todos.length, overdue: todos.filter((t) => t.overdue).length, next: todos.slice(0, SHOW_TODOS) },
      projects: { open: projects.length, overdue: projects.filter((p) => p.overdue).length, list: projects.slice(0, SHOW_PROJECTS), ids: projects.map((p) => p.id) },
      deals: {
        open: liveDeals.filter((p) => p.ownerId === person.id).length,
        todos: input.tasks.filter((t) => t.assigneeId === person.id && t.onDeal).length,
      },
      spaces: input.spaces.filter((s) => s.profileId === person.id).map(({ name, slug, role }) => ({ name, slug, role })),
      libraryRoles: [...new Set(input.roles.filter((r) => r.profileId === person.id).map((r) => r.role))].sort(),
      worksWith: [...shared.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => ({ id, name: nameOf(id) })),
      astro: astroLine(astro.get(person.id) ?? null),
      chemistry: [],
      humanDesign: hdLine(astro.get(person.id) ?? null),
    }]
  })

  const order = (g: TeamGroup) => TEAM_GROUPS.findIndex((x) => x.key === g)
  cards.sort((a, b) => order(a.group) - order(b.group) || a.name.localeCompare(b.name))

  const pairs: TeamPair[] = []
  for (let i = 0; i < cards.length; i++) {
    for (let j = i + 1; j < cards.length; j++) {
      const a = cards[i]
      const b = cards[j]
      const c = teamChemistry(astro.get(a.id) ?? null, astro.get(b.id) ?? null)
      if (!c) continue
      pairs.push({ a: a.id, b: b.id, aName: a.name, bName: b.name, score: c.score, reason: c.reason, band: c.band, strengths: c.strengths, watch: c.watch })
      a.chemistry.push({ id: b.id, name: b.name, score: c.score, reason: c.reason, band: c.band })
      b.chemistry.push({ id: a.id, name: a.name, score: c.score, reason: c.reason, band: c.band })
    }
  }
  pairs.sort((x, y) => y.score - x.score)
  for (const c of cards) c.chemistry.sort((x, y) => y.score - x.score).splice(3)

  const byGroup = Object.fromEntries(TEAM_GROUPS.map((g) => [g.key, cards.filter((c) => c.group === g.key).length])) as Record<TeamGroup, number>
  return {
    cards,
    pairs,
    totals: {
      people: cards.length,
      openTodos: cards.reduce((n, c) => n + c.todos.open, 0),
      overdueTodos: cards.reduce((n, c) => n + c.todos.overdue, 0),
      openProjects: livePlans.filter((p) => (p.ownerId && onTeam.has(p.ownerId)) || p.memberIds.some((id) => onTeam.has(id))).length,
      byGroup,
    },
  }
}
