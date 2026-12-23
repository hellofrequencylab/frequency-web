// THE SPACE METER SEAM (ADR-917, docs/VALUE-LADDER.md Phase 3b). The ONE server-side wrapper that
// turns a pure meter row (lib/pricing/feature-meters.ts) into a real answer about a real Space:
// resolve the Space's plan, resolve whether the gates bite yet, apply the grandfather rule, and hand
// back a verdict a write seam can refuse on.
//
// It is the metered sibling of lib/spaces/function-access.ts (which composes the pure function
// resolver with `featureAllowed`). Same shape, same contract, one dimension different: a GATE asks
// "is this feature on your plan", a METER asks "have you used up this plan's allowance of it".
//
// 🔴 THE THREE RULES THIS MODULE EXISTS TO KEEP.
//
//  1. FAIL-SAFE, ALWAYS. Every read here degrades to GRANTED. Under-enforcing a cap is recoverable;
//     wrongly locking an owner out of their own list is not (Gate 4, fail-direction review). There is
//     no error path in this file that returns `allowed: false`.
//
//  2. THE ROOT SPACE IS NEVER METERED. `spaces.type = 'root'` is Frequency's own hub, not a customer
//     tenant: its `contacts` rows are the platform's marketing list and its QR codes are the
//     platform's own codes. It carries `plan = null`, which `asSpacePlan` narrows to 'free'
//     (default-deny, correct for a tenant), so without this carve-out every platform-scoped write
//     would be measured against the FREE customer allowance. That is not a hypothetical: production
//     holds 567 root contacts and 36 root QR codes today, and the live QR cap already refuses a 37th.
//
//  3. THE CAP APPLIES TO GROWTH FROM TODAY. The grandfather floor lives in `allowanceVerdict`; every
//     caller here passes the LIVE count, so the effective cap is never below what the owner already
//     has. A full meter stops the next write and nothing else: it never hides, deletes, or blocks
//     read/export of what is already there.
//
// PURCHASED ALLOWANCES (Path B pricing answers 1 and 4). This seam is also the ONE read boundary for the
// purchased-allowance ledger (`space_plan_allocations`, read through lib/pricing/allocations.ts). The cap
// applied to a meter is the HIGHER of the plan's own cap and what the Space currently holds a paid
// allocation for. Two grants for one meter never stack, an unlimited plan stays unlimited, and an
// allocation counts even where the plan's row says 0 or where no plan row exists yet. A purchase can
// only ever RAISE a cap, so the ledger read keeps rule 1: unreadable means "no allocation", and the
// plan's cap applies exactly as it did before the ledger existed. When an allocation lapses the cap
// returns to the plan's, and rule 3 keeps everything the Space already made.
//
// COST: the go-live SWITCH is resolved before the Space read, so through the whole beta grace window a
// metered write costs one cached flag lookup and nothing else. Callers that must COUNT (contacts, the
// month's sends) check the same switch before counting, for the same reason.

import { inheritedSpacePlan } from '@/lib/collective/member-spaces-store'
import { createAdminClient } from '@/lib/supabase/admin'
import { featureGatesLive } from '@/lib/pricing/settings'
import { type SpacePlan } from '@/lib/pricing/plans'
import {
  allowanceVerdict,
  featureMeter,
  type AllowanceVerdict,
} from '@/lib/pricing/feature-meters'
import { isAllocationFeatureKey } from '@/lib/pricing/allocation-plan'
import { purchasedAllowance } from '@/lib/pricing/allocations'

/** A Space's verdict on one metered dimension: the pure verdict plus who it was measured for. */
export interface SpaceAllowanceVerdict extends AllowanceVerdict {
  featureKey: string
  /** The plan the allowance was read from ('free' for an unset / unknown label). */
  plan: SpacePlan
  /** True when this Space is outside the metered model entirely (the platform root hub). */
  exempt: boolean
  /** The quantity of this meter the Space currently holds a paid allocation for, when one was read.
   *  Absent or null when it holds none, the read failed, or the read was not needed. */
  purchased?: number | null
  /** True when `allowance` is the purchased quantity because it is higher than the plan's own cap. */
  purchasedApplies?: boolean
}

/** The Space columns a meter decision needs. `type` is not on every generated row shape (ADR-246), so
 *  this is a narrow, untyped read rather than a full `getSpaceById` (which would drag capabilities,
 *  entitlements, and a second round trip into a hot write path). */
interface SpacePlanRow {
  type?: string | null
  plan?: string | null
}

/** Read a Space's plan + type. FAIL-SAFE to `{}`, which resolves as plan 'free' and NOT exempt; the
 *  callers below then never enforce on a failed read, so a null row can only under-enforce. */
async function readSpacePlanRow(spaceId: string): Promise<SpacePlanRow | null> {
  try {
    const { data } = (await createAdminClient()
      .from('spaces')
      .select('type, plan')
      .eq('id', spaceId)
      .maybeSingle()) as { data: SpacePlanRow | null }
    return data ?? null
  } catch {
    return null
  }
}

/**
 * Has staff waived every limit on this Space (`spaces.limits_waived`, LIVE-822)? THE one reader of the
 * comp override, asked by every enforcement seam only once it is about to apply a cap or refuse a
 * gate, so a normal Space never pays for the read. Its own request, not a column on a shared select:
 * the column ships in a migration applied by hand, and selecting it before then would fail the whole
 * read (42703). FAIL-CLOSED to false: an unreadable flag enforces the plan as usual, never waives.
 */
export async function spaceLimitsWaived(spaceId: string | null | undefined): Promise<boolean> {
  const id = (spaceId ?? '').trim()
  if (!id) return false
  try {
    const { data, error } = (await createAdminClient()
      .from('spaces')
      .select('limits_waived')
      .eq('id', id)
      .maybeSingle()) as { data: { limits_waived?: boolean | null } | null; error: unknown }
    if (error) return false
    return data?.limits_waived === true
  } catch {
    return false
  }
}

/** The granted (never-blocking) verdict, used for every fail-safe and exempt path. */
function granted(featureKey: string, plan: SpacePlan, used: number, exempt: boolean): SpaceAllowanceVerdict {
  return {
    allowed: true,
    allowance: null,
    effective: null,
    used: Math.max(0, Math.trunc(Number.isFinite(used) ? used : 0)),
    remaining: null,
    grandfathered: false,
    enforced: false,
    featureKey,
    plan,
    exempt,
  }
}

/** The purchased quantity of one meter for a Space, or null. FAIL-SAFE to null: a ledger that cannot be
 *  read is "no allocation", so the plan's own cap applies and nothing is refused because a read failed. */
async function readPurchased(spaceId: string, featureKey: string): Promise<number | null> {
  try {
    const quantity = await purchasedAllowance(spaceId, featureKey)
    if (typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity < 0) return null
    return Math.trunc(quantity)
  } catch {
    return null
  }
}

/** The enforced verdict for a numeric cap, with the grandfather floor at the live count (rule 3). The
 *  same arithmetic as `allowanceVerdict`, for a cap that did not come from the plan's row. PURE. */
function cappedVerdict(allowance: number, used: number): AllowanceVerdict {
  const u = Math.max(0, Math.trunc(Number.isFinite(used) ? used : 0))
  const effective = Math.max(allowance, u)
  return {
    allowed: u < effective,
    allowance,
    effective,
    used: u,
    remaining: Math.max(0, effective - u),
    grandfathered: effective > allowance,
    enforced: true,
  }
}

/**
 * May this Space add ONE more of a metered thing? THE seam every counted write calls.
 *
 * @param spaceId    the Space the write belongs to
 * @param featureKey a PLAN-axis key in PLACEHOLDER_METER_LIMITS ('space_crm', 'space_email', …)
 * @param used       the Space's CURRENT usage on that dimension (the caller counts; counting is
 *                   cheap and specific, and a shared counter here would guess the wrong query)
 * @param opts.alwaysOn  set ONLY for a cap that already bites today (the QR code cap). Everything
 *                   else rides `featureGatesLive()` so nothing new bites during the beta grace
 *                   window. Never set this to make a NEW cap bite early.
 *
 * PURCHASED ALLOWANCES: where the Space holds a current paid allocation for this meter, the cap is the
 * higher of that and the plan's (see the header). The verdict's `allowance` is then the purchased
 * quantity, with `purchased` and `purchasedApplies` saying so.
 *
 * FAIL-SAFE: any error, an unknown Space, a non-metered key, or the root hub returns GRANTED.
 */
export async function spaceAllowanceVerdict(
  spaceId: string,
  featureKey: string,
  used: number,
  opts: { alwaysOn?: boolean } = {},
): Promise<SpaceAllowanceVerdict> {
  const id = (spaceId ?? '').trim()
  if (!id) return granted(featureKey, 'free', used, true)
  // A key with no meter row has no plan quantity to enforce. Unless it is a key a Space can BUY an
  // allowance for, there is nothing to look up: answer before touching the database.
  const hasPlanRow = Boolean(featureMeter(featureKey))
  const purchasable = isAllocationFeatureKey(featureKey)
  if (!hasPlanRow && !purchasable) return granted(featureKey, 'free', used, true)

  // Resolve the SWITCH before the Space read, so a meter that cannot bite costs nothing. Through the
  // whole beta grace window this is the only line that runs for contacts and sends.
  let gatesLive = false
  if (opts.alwaysOn) {
    gatesLive = true
  } else {
    try {
      gatesLive = await featureGatesLive()
    } catch {
      gatesLive = false // RULE 1: a flag read that fails never turns a cap ON.
    }
  }
  if (!gatesLive) return granted(featureKey, 'free', used, false)

  let row: SpacePlanRow | null = null
  try {
    row = await readSpacePlanRow(id)
  } catch {
    row = null
  }
  // Unknown Space: we cannot prove which plan's allowance applies, so we do not enforce one.
  if (!row) return granted(featureKey, 'free', used, true)
  const plan = await inheritedSpacePlan(id, row.plan ?? null)
  // RULE 2: the platform root hub is never a metered tenant.
  if ((row.type ?? '') === 'root') return granted(featureKey, plan, used, true)

  // A PURCHASABLE KEY WITH NO PLAN ROW YET. The plan publishes no cap for it, so nothing is enforced
  // unless the Space bought an allowance, and then that quantity is the cap. No allocation (or an
  // unreadable ledger) keeps the answer this seam always gave for a key with no row: granted.
  if (!hasPlanRow) {
    const purchased = await readPurchased(id, featureKey)
    if (purchased === null) return granted(featureKey, plan, used, true)
    if (await spaceLimitsWaived(id)) return { ...granted(featureKey, plan, used, false), purchased }
    return { ...cappedVerdict(purchased, used), featureKey, plan, exempt: false, purchased, purchasedApplies: true }
  }

  // RULE 3: pass the live count as the grandfather floor, so the cap governs growth from today only.
  const verdict = allowanceVerdict(featureKey, plan, used, { gatesLive, floor: used })
  // The plan caps this meter. A current paid allocation that is HIGHER replaces the cap (never added to
  // it). Read only here: an unlimited or unenforced verdict cannot be raised, so it costs no read.
  let lifted: AllowanceVerdict = verdict
  let purchased: number | null = null
  if (verdict.enforced && verdict.allowance !== null && purchasable) {
    purchased = await readPurchased(id, featureKey)
    if (purchased !== null && purchased > verdict.allowance) lifted = cappedVerdict(purchased, used)
  }
  const purchasedApplies = lifted !== verdict
  // LIVE-822: a staff comp Space has no caps. Read only when a cap would actually apply.
  if (lifted.enforced && (await spaceLimitsWaived(id))) {
    return { ...allowanceVerdict(featureKey, plan, used, { gatesLive, floor: used, limitsWaived: true }), featureKey, plan, exempt: false }
  }
  return purchasable
    ? { ...lifted, featureKey, plan, exempt: false, purchased, purchasedApplies }
    : { ...lifted, featureKey, plan, exempt: false }
}

/** How many more writes fit for this Space, or null when nothing is being enforced (unlimited plan,
 *  gates not live, exempt Space). The bulk form, for an importer that needs a headroom number rather
 *  than a yes/no per row. FAIL-SAFE to null (no limit applied). */
export async function spaceAllowanceHeadroom(
  spaceId: string,
  featureKey: string,
  used: number,
  opts: { alwaysOn?: boolean } = {},
): Promise<number | null> {
  const verdict = await spaceAllowanceVerdict(spaceId, featureKey, used, opts)
  return verdict.enforced ? verdict.remaining : null
}

// ⚠️ NO SHARED "you are at your allowance" SENTENCE LIVES HERE, deliberately. Each refusal already has
// a call site that knows what was being attempted (a code, a month of sends, a row in a CSV), and a
// generic sentence would read wrong in at least one of them ("you keep every one of them" is true of a
// contact list and meaningless of a send quota). Writing one anyway would be exactly the decorative
// export this phase spent its budget deleting. The in-context prompts are Phase 4's job.
