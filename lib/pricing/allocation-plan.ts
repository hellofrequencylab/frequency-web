// QUOTE TO ENTITLEMENT, THE PURE HALF (Path B pricing answers 1, 3, 4 and 5).
//
// The planner (lib/apps/plan-preview.ts) only estimates. This file turns a VALIDATED planner selection
// into the allowance rows a settled subscription would grant, and packs that selection into the one
// short string a Stripe subscription can carry. No database, no Stripe, no clock: everything here is a
// function of its input, so the webhook, the checkout and the tests all compute the same answer.
//
// 🔴 NEVER TRUST A CLIENT TOTAL. Nothing here reads a price, an allowance or a capacity that a browser
// sent. The only input is the selection itself (price point, the six parts, the add-ons), it is
// re-validated with the planner's own `isPlan`, and every quantity is recomputed with the planner's own
// `quote`. A planner link, local storage and an exported file are never proof of anything (answer 1).
//
// WHO READS WHAT: lib/pricing/allocations.ts reads the ledger these rows are written to,
// lib/billing/space-plan-allocations.ts writes them from the Stripe webhook, and
// lib/pricing/space-allowance.ts (spaceAllowanceVerdict) is the one place a cap is decided.

import { isPlan, meterKeys, quote, type Plan } from '@/lib/apps/plan-preview'

/** Where an allowance came from: a purchased plan mix, or a scoped standalone add-on grant. */
export type AllocationSourceKind = 'mix' | 'addon'

/** One allowance a settled subscription grants: this much of this SERVER meter. */
export interface AllocationGrant {
  /** The server meter key (`space_qr`, `space_checkin_stations`, ...), never a planner key. */
  featureKey: string
  /** How many the Space may hold (or use a month, for a monthly meter). A whole number, 0 or more. */
  quantity: number
  sourceKind: AllocationSourceKind
}

/** PLANNER METER KEY -> SERVER METER KEY for the nine limits a plan mix sells. The slider's own map, so
 *  nothing can be sold that the server does not count (owner ruling 3A, 2026-12-22). */
export const PLANNER_METER_KEYS: Readonly<Record<string, string>> = meterKeys

/** What a standalone app grants, when one can be sold. Bookings' rooms or staff has no server key, so it
 *  is described as included and never written to the ledger. */
const STANDALONE_METER_KEYS: Readonly<Record<string, string>> = {
  codes: 'space_qr',
  stations: 'space_checkin_stations',
}

/** Keys the ledger can still read although no mix sells them now: automation runs and team seats left the
 *  slider on 2026-12-22. Nothing writes them. */
const RESERVED_FEATURE_KEYS: readonly string[] = ['space_automation', 'space_team']

/** PLANNER EXPANSION -> the add-on grant it buys (answer 5).
 *   maps  -> `mindmap_expanded`: saved-map capacity, 24 (up from 12). The proposed 16 versions (up from
 *            8) ride on the same grant: the meter that enforces it reads "expanded or not" from here.
 *   chart -> `onesky_client_reports`: 1, meaning the Space holds the client-report grant. It is a
 *            yes-or-no grant for authorized report operators, never a count of personal charts. */
export const EXPANSION_GRANTS: Readonly<Record<'maps' | 'chart', { featureKey: string; quantity: number }>> = {
  maps: { featureKey: 'mindmap_expanded', quantity: 24 },
  chart: { featureKey: 'onesky_client_reports', quantity: 1 },
}

/** Every server meter key the ledger may hold. The meter seam only looks for a purchased allowance on
 *  these, so a key that can never be bought costs no database read. */
export const ALLOCATION_FEATURE_KEYS: readonly string[] = [
  ...new Set([
    ...Object.values(PLANNER_METER_KEYS),
    ...Object.values(STANDALONE_METER_KEYS),
    ...Object.values(EXPANSION_GRANTS).map((g) => g.featureKey),
    ...RESERVED_FEATURE_KEYS,
  ]),
]

const ALLOCATION_FEATURE_KEY_SET: ReadonlySet<string> = new Set(ALLOCATION_FEATURE_KEYS)

/** Can this server meter key carry a purchased allowance at all? PURE. */
export function isAllocationFeatureKey(featureKey: string | null | undefined): boolean {
  return typeof featureKey === 'string' && ALLOCATION_FEATURE_KEY_SET.has(featureKey)
}

/** The server meter key for a planner meter key, or null when the server has nothing to count. PURE. */
export function serverMeterKey(plannerKey: string): string | null {
  if (Object.hasOwn(PLANNER_METER_KEYS, plannerKey)) return PLANNER_METER_KEYS[plannerKey]!
  return Object.hasOwn(STANDALONE_METER_KEYS, plannerKey) ? STANDALONE_METER_KEYS[plannerKey]! : null
}

/**
 * The allowance rows a settled subscription for this selection grants. PURE.
 *
 * - A Space mix (`mode: 'space'`) grants one `mix` row per mapped meter, at the quantity the planner's
 *   own `quote` computes for that price point and those parts.
 * - A standalone selection (`mode: 'solo'`) grants `addon` rows for the apps picked, and no plan label.
 * - Each selected expansion grants its `addon` row in either mode.
 * - An unlimited allowance writes no row: the plan itself is unlimited there, and a row could only be read
 *   as a cap (Collective's Journeys and funnels).
 * - A meter with no server key is skipped, and two grants for one meter never stack: the larger stays.
 *
 * An invalid selection grants NOTHING (an empty list), never an error and never a guess.
 */
export function allocationGrantsForPlan(plan: unknown): AllocationGrant[] {
  if (!isPlan(plan)) return []
  let capacity: Record<string, number>
  try {
    capacity = quote(plan).capacity
  } catch {
    return []
  }
  const kind: AllocationSourceKind = plan.mode === 'space' ? 'mix' : 'addon'
  const grants = new Map<string, AllocationGrant>()
  const add = (featureKey: string, quantity: number, sourceKind: AllocationSourceKind) => {
    if (!Number.isSafeInteger(quantity) || quantity < 0) return
    const id = `${sourceKind}:${featureKey}`
    const held = grants.get(id)
    if (!held || quantity > held.quantity) grants.set(id, { featureKey, quantity, sourceKind })
  }
  for (const [plannerKey, quantity] of Object.entries(capacity)) {
    const featureKey = serverMeterKey(plannerKey)
    if (featureKey) add(featureKey, quantity, kind)
  }
  for (const expansion of plan.selected) {
    const grant = EXPANSION_GRANTS[expansion]
    if (grant) add(grant.featureKey, grant.quantity, 'addon')
  }
  return [...grants.values()].sort(
    (a, b) => a.featureKey.localeCompare(b.featureKey) || a.sourceKind.localeCompare(b.sourceKind),
  )
}

// ── The compact selection a Stripe subscription carries ──────────────────────────────────────────────
// Stripe metadata holds at most 50 keys and 500 characters a value. The whole selection fits in ONE
// value of at most 60 characters: `v4|s|99|m|100.100.100.100.100.100|chart.maps|qr`.
// Fields: format, mode (s = Space mix, o = standalone), price point, cadence (m or y), the six parts,
// the expansions, the standalone apps. `held` is a slider lock in the planner and buys nothing, so it
// is not carried. A v3 code (the eight-part slider, never sold) reads as nothing. Totals, allowances and prices are deliberately NOT carried: they are recomputed.

/** The subscription / session metadata key that carries the compact selection. */
export const PLAN_MIX_METADATA_KEY = 'plan_mix'

const PLAN_CODE_FORMAT = 'v4'
/** No valid code is longer than this (see the layout above); anything longer is refused unread. */
const PLAN_CODE_MAX_LENGTH = 120

const EXPANSION_ORDER = ['chart', 'maps'] as const
const STANDALONE_ORDER = ['book', 'events', 'qr'] as const

/** Pack a planner selection into its compact code, or null when the selection is not valid. PURE. */
export function encodePlanSelection(plan: unknown): string | null {
  if (!isPlan(plan)) return null
  return [
    PLAN_CODE_FORMAT,
    plan.mode === 'space' ? 's' : 'o',
    String(plan.price),
    plan.annual ? 'y' : 'm',
    plan.parts.join('.'),
    EXPANSION_ORDER.filter((k) => plan.selected.includes(k)).join('.'),
    STANDALONE_ORDER.filter((k) => plan.standalone.includes(k)).join('.'),
  ].join('|')
}

const WHOLE_NUMBER = /^(0|[1-9][0-9]{0,3})$/

function names<T extends string>(field: string, allowed: readonly T[]): T[] | null {
  if (field === '') return []
  const parts = field.split('.')
  if (new Set(parts).size !== parts.length) return null
  return parts.every((p) => (allowed as readonly string[]).includes(p)) ? (parts as T[]) : null
}

/** Read a compact code back into a planner selection, or null for anything that is not exactly one.
 *  STRICT: an unknown format, a stray field, a non-canonical number or a selection the planner's own
 *  `isPlan` refuses all read as null, and a null grants nothing. PURE. */
export function decodePlanSelection(code: unknown): Plan | null {
  if (typeof code !== 'string' || code.length === 0 || code.length > PLAN_CODE_MAX_LENGTH) return null
  const fields = code.split('|')
  if (fields.length !== 7) return null
  const [format, mode, price, cadence, parts, selected, standalone] = fields as [string, string, string, string, string, string, string]
  if (format !== PLAN_CODE_FORMAT) return null
  if (mode !== 's' && mode !== 'o') return null
  if (cadence !== 'm' && cadence !== 'y') return null
  if (!WHOLE_NUMBER.test(price)) return null
  const partFields = parts.split('.')
  if (!partFields.every((p) => WHOLE_NUMBER.test(p))) return null
  const expansions = names(selected, EXPANSION_ORDER)
  const apps = names(standalone, STANDALONE_ORDER)
  if (!expansions || !apps) return null
  const plan: Plan = {
    price: Number(price),
    parts: partFields.map(Number),
    held: [],
    annual: cadence === 'y',
    mode: mode === 's' ? 'space' : 'solo',
    selected: expansions,
    standalone: apps,
  }
  return isPlan(plan) ? plan : null
}

/** The planner selection a subscription's (or session's) metadata carries, or null. PURE. */
export function planSelectionFromMetadata(metadata: Record<string, unknown> | null | undefined): Plan | null {
  return decodePlanSelection(metadata?.[PLAN_MIX_METADATA_KEY])
}
