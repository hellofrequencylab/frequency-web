// ROLE DASHBOARDS ON CONSOLE TODAY (LIVE-3730, owner 2026-12-14). PURE: the stored shape, the three first
// dashboards, and the rule for who sees which.
//
// Owner cards 2026-12-14 16:10Z: a person gets their dashboard BY STAFF ROLE, and any person can be pinned to
// any dashboard on /admin/dashboards; the dashboard sits ABOVE the to-dos on Today, with tabs to look at the
// other dashboards the viewer may see.
//
// The whole set is one JSON value in platform_settings (key CONSOLE_DASHBOARDS_KEY), so a dashboard is made,
// renamed or re-carded on the site with no migration. With no row stored, DEFAULT_DASHBOARDS is used.
//
// A STORED SET WINS WHOLE (LIVE-3747). The first save on /admin/dashboards stores all the dashboards, and
// from then on a card added to a default below does NOT appear by itself: it is in the card picker, and a
// person adds it there. Until that first save the defaults below are what everyone sees.

import { STAFF_ROLES, staffCan, type StaffRole } from '@/lib/core/staff-roles'
import type { WebRole } from '@/lib/core/roles'
import { cardDef, type DashboardCardDef } from './cards'

export const CONSOLE_DASHBOARDS_KEY = 'console_dashboards'

interface ConsoleDashboard {
  /** Stable key, lowercase letters, digits and dashes. */
  key: string
  name: string
  description: string
  /** Card keys in the order they render. */
  cards: string[]
}

export interface DashboardSet {
  dashboards: ConsoleDashboard[]
  /** The dashboard everyone without a role or a pin sees. Always one of `dashboards`. */
  defaultKey: string
  /** Staff role → dashboard key. */
  byRole: Partial<Record<StaffRole, string>>
  /** Profile id → dashboard key. Beats the role. */
  byPerson: Record<string, string>
}

export const DEFAULT_DASHBOARDS: DashboardSet = {
  dashboards: [
    {
      key: 'default',
      name: 'Default',
      description: 'What everyone sees on Today: the week ahead, new people and the latest activity.',
      cards: ['my-onboarding', 'week-events', 'signups', 'activity', 'messages'],
    },
    {
      key: 'janitor',
      name: 'Janitor',
      description: 'Everything critical: what is broken, stuck or waiting across the whole platform.',
      cards: ['site-watch', 'payments-trouble', 'support-queue', 'reports-queue', 'email-health', 'onboarding-stuck', 'coo-money', 'sales', 'signups', 'activity', 'my-onboarding'],
    },
    {
      key: 'coo',
      name: 'COO',
      description: 'Operations: the year-one goals, money, host health, the weekly check-in, grants, the budget, Deals, new Spaces and support.',
      cards: ['my-onboarding', 'coo-scoreboard', 'coo-money', 'coo-hosts', 'coo-check-in', 'coo-grants', 'coo-budget', 'host-health', 'deals', 'week-events', 'new-spaces', 'support-queue', 'sales'],
    },
  ],
  defaultKey: 'default',
  byRole: { owner: 'janitor', operations: 'coo' },
  byPerson: {},
}

const KEY_RE = /^[a-z0-9][a-z0-9-]{0,39}$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A stored value read back as a whole, valid set: unknown cards and dangling assignments drop, and a set
 *  with no usable dashboard falls back to DEFAULT_DASHBOARDS. Never throws. */
export function parseDashboardSet(raw: unknown): DashboardSet {
  let v: unknown = raw
  if (typeof v === 'string') {
    try { v = JSON.parse(v) } catch { return DEFAULT_DASHBOARDS }
  }
  if (!v || typeof v !== 'object') return DEFAULT_DASHBOARDS
  const o = v as Record<string, unknown>
  const seen = new Set<string>()
  const dashboards: ConsoleDashboard[] = []
  for (const d of Array.isArray(o.dashboards) ? o.dashboards : []) {
    if (!d || typeof d !== 'object') continue
    const r = d as Record<string, unknown>
    const key = typeof r.key === 'string' ? r.key : ''
    if (!KEY_RE.test(key) || seen.has(key)) continue
    seen.add(key)
    const cards = [...new Set((Array.isArray(r.cards) ? r.cards : []).filter((c): c is string => typeof c === 'string' && !!cardDef(c)))]
    dashboards.push({
      key,
      name: typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 60) : key,
      description: typeof r.description === 'string' ? r.description.trim().slice(0, 240) : '',
      cards,
    })
  }
  if (!dashboards.length) return DEFAULT_DASHBOARDS
  const has = (k: unknown): k is string => typeof k === 'string' && seen.has(k)
  const defaultKey = has(o.defaultKey) ? o.defaultKey : dashboards[0].key
  const byRole: Partial<Record<StaffRole, string>> = {}
  const roles = (o.byRole && typeof o.byRole === 'object' ? o.byRole : {}) as Record<string, unknown>
  for (const role of STAFF_ROLES) if (has(roles[role])) byRole[role] = roles[role] as string
  const byPerson: Record<string, string> = {}
  const people = (o.byPerson && typeof o.byPerson === 'object' ? o.byPerson : {}) as Record<string, unknown>
  for (const [id, k] of Object.entries(people)) if (UUID_RE.test(id) && has(k)) byPerson[id] = k
  return { dashboards, defaultKey, byRole, byPerson }
}

export interface DashboardViewer {
  profileId: string
  webRole: WebRole
  /** The viewer's team_members role, if any. */
  staffRole: StaffRole | null
}

/** The staff role the dashboard rule reads: the team_members role, else the coarse web role (a janitor is
 *  the Owner tier, a site admin the Admin tier, ADR-223). */
function effectiveStaffRole(v: Pick<DashboardViewer, 'webRole' | 'staffRole'>): StaffRole | null {
  if (v.staffRole) return v.staffRole
  if (v.webRole === 'janitor') return 'owner'
  if (v.webRole === 'admin') return 'admin'
  return null
}

/** Which dashboard this viewer lands on: their pin, else their role's, else the default. */
export function pickDashboard(set: DashboardSet, viewer: DashboardViewer): ConsoleDashboard {
  const find = (k: string | undefined) => (k ? set.dashboards.find((d) => d.key === k) : undefined)
  const role = effectiveStaffRole(viewer)
  return find(set.byPerson[viewer.profileId]) ?? (role ? find(set.byRole[role]) : undefined) ?? find(set.defaultKey) ?? set.dashboards[0]
}

/** Whether the viewer may see a card's data. The Janitor (web role janitor) sees every card. */
export function canSeeCard(def: DashboardCardDef, viewer: Pick<DashboardViewer, 'webRole' | 'staffRole'>): boolean {
  if (viewer.webRole === 'janitor') return true
  if (!def.need) return true
  if (def.need === 'janitor') return false
  return staffCan(effectiveStaffRole(viewer), def.need.domain, def.need.level)
}

/** A dashboard's cards this viewer may see, in order. */
export function visibleCards(d: ConsoleDashboard, viewer: Pick<DashboardViewer, 'webRole' | 'staffRole'>): DashboardCardDef[] {
  return d.cards.map(cardDef).filter((c): c is DashboardCardDef => !!c && canSeeCard(c, viewer))
}

/** The dashboards offered as tabs: the viewer's own first, then the rest in stored order. A Janitor or Admin
 *  can look at every dashboard; anyone else sees only their own and the default. */
export function dashboardTabs(set: DashboardSet, viewer: DashboardViewer): ConsoleDashboard[] {
  const own = pickDashboard(set, viewer)
  const role = effectiveStaffRole(viewer)
  const all = role === 'owner' || role === 'admin'
  const rest = set.dashboards.filter((d) => d.key !== own.key && (all || d.key === set.defaultKey))
  return [own, ...rest]
}
