// SPACE PLANS, the billing axis for a Space (the tenant), the sibling of the personal
// EntitlementTier (lib/core/entitlement.ts). PURE + framework-independent (no Supabase/Next),
// like lib/core/* and lib/spaces/entitlements.ts, so it's trivially unit-testable.
//
// PRICING LADDER PHASE A (ADR-458, docs/PRICING-LADDER-PLAN.md §1/§3). The 7 legacy plans collapse
// to FOUR: free / pro / nonprofit / organization. `spaces.type` stays as identity/skin, decoupled
// from the plan. Pro is a strong CORE plus four toggle ADD-ONS (Marketing, AI Engine, Team,
// Branding); Nonprofit + Organization are all-inclusive (core plus every add-on). The legacy plans
// fold in: practitioner/business -> pro, partner -> pro (comped), whitelabel -> pro + the Branding
// add-on key. White-label is no longer a plan, it is the Branding add-on.
//
// This module gives the labels a typed home + the plan/add-on -> entitlement-keys maps (which
// `spaces.entitlements.billing` keys a plan + active add-ons unlock), so the resolver (setSpacePlan /
// setSpaceAddons, lib/pricing/space-plan.ts) can SET-TO-TARGET the billing namespace the
// `spaceHasEntitlement` UNION reader consumes (lib/spaces/entitlements.ts). We do NOT restructure
// the readers here; this only computes the keys they read.

/** The Space billing tiers (the spaces.plan label). 'free' = no paid plan. The five-tier ladder
 *  (ADR-1709) puts Collective back as its own rung ABOVE Business: free Space runs, Business sells,
 *  Collective connects (groups of groups, member Spaces included). Non Profit ($39) is the Business
 *  toolkit, verified; Non Profit Collective is the Collective toolkit, verified; Independent (~$249)
 *  adds white-label and rides `network_connected=false`. Capability rank is NOT array position:
 *  read `planRank` below (business ~ nonprofit ~ independent < collective ~ nonprofit_collective).
 *  Legacy `pro`/`practitioner` labels still fold in through LEGACY_PLAN_REMAP. */
export const SPACE_PLANS = [
  'free',
  'business',
  'nonprofit',
  'independent',
  'collective',
  'nonprofit_collective',
  // NETWORK (owner ruling 2026-10-15, SCAN-956): one owner running many groups (chapters), the rung
  // above Collective. Quote only until its Stripe prices exist (NETWORK_PLAN below).
  'network',
] as const

export type SpacePlan = (typeof SPACE_PLANS)[number]

/** CAPABILITY rank of a Space plan (ADR-1709). Business, Non Profit and Independent share the Business
 *  depth (1); Collective and Non Profit Collective share the Collective depth (2). Gates and the beta
 *  notice compare these, never array positions, so a Non Profit never clears a Collective floor. */
export const PLAN_CAPABILITY_RANK: Record<SpacePlan, number> = {
  free: 0,
  business: 1,
  nonprofit: 1,
  independent: 1,
  collective: 2,
  nonprofit_collective: 2,
  network: 3,
}

/** The capability rank of any plan label (legacy labels narrow first; unknown is free, 0). PURE. */
export function planRank(raw: string | null | undefined): number {
  return PLAN_CAPABILITY_RANK[asSpacePlan(raw)] ?? 0
}

/** The plan a STAFF-WAIVED Space is gated at (LIVE-822, `spaces.limits_waived`): Collective, unless the
 *  plan already ranks there. Network (SCAN-956) ranks above it but is never granted by a waiver: it is a
 *  quoted plan staff set on purpose. Every plan gate then opens; the counted caps
 *  are lifted separately at the meter seam. PURE. */
export function limitsWaivedPlan(raw: string | null | undefined): SpacePlan {
  const plan = asSpacePlan(raw)
  return PLAN_CAPABILITY_RANK[plan] >= PLAN_CAPABILITY_RANK.collective ? plan : 'collective'
}

/** Operator-facing label for a Space tier (member/operator copy, plain voice, no em dashes). "Business" and
 *  "Non Profit" are public designators; Independent is the unadvertised white-label tier
 *  (NAMING.md, ADR-811, LIVE-227). Collective is a plan label again (ADR-1709). */
export const SPACE_PLAN_LABEL: Record<SpacePlan, string> = {
  free: 'Free',
  business: 'Business',
  nonprofit: 'Non Profit',
  independent: 'Independent',
  collective: 'Collective',
  nonprofit_collective: 'Non Profit Collective',
  network: 'Network',
}

// ── NETWORK (owner ruling 2026-10-15, SCAN-956) ─────────────────────────────────────────────────────
// The rule that splits the top tier: COLLECTIVE is many owners working together (a hub linking partner
// Spaces); NETWORK is one owner running many groups, its chapters. These are the approved numbers.
// The Stripe prices exist (owner "Create all six", 2026-10-16), so `stripePriceId` is the base monthly
// price and every surface offers checkout (networkCheckoutOpen, SCAN-980). Set it back to null to return
// to "Talk to us". Independent Network is quote only and is not in the catalog at all.

/** What a Network pays Frequency for each client website it resells (owner 2026-10-21, ADR-1816). A volume
 *  ladder on live sites, the custom domain included: $39 for sites 1 to 10, $29 for 11 to 25, $19 from 26.
 *  Badge removal is +$15 a site. The Network bills its own people outside Frequency. PURE data. */
export const NETWORK_SITE_PLAN = {
  tiers: [
    { upTo: 10, cents: 3_900 },
    { upTo: 25, cents: 2_900 },
    { upTo: Infinity, cents: 1_900 },
  ],
  badgeRemovalCents: 1_500,
} as const

/** The Network plan's catalog values. PURE data, the one place they are written down. */
export const NETWORK_PLAN = {
  /** The Partner Network is priced as a base plus a price per chapter (owner 2026-10-21): $299 a month plus
   *  $59 for each chapter, three chapters at the least, so a Network starts at $476. The Stripe base price
   *  bundles the first three chapters (base + 3 chapters); more ride the chapter price. */
  baseCents: 29_900,
  /** Each chapter (owner 2026-10-20), counted from the first. */
  chapterCents: 5_900,
  /** The three chapters every Network starts with, billed in the starting price: baseCents + 3 x chapterCents. */
  includedChapters: 3,
  /** From $476/mo: the base plus the three chapters a Network starts with (ADR-1817). "Included" never means free. */
  monthlyCents: 29_900 + 3 * 5_900,
  /** Verified non profit rate: $239 plus $47 a chapter, about 20% under the Partner rate. */
  nonprofitBaseCents: 23_900,
  nonprofitChapterCents: 4_700,
  nonprofitMonthlyCents: 23_900 + 3 * 4_700,
  /** Each chapter past the included three. */
  extraChapterCents: 5_900,
  /** Each chapter past the included three, for a verified non profit. */
  nonprofitExtraChapterCents: 4_700,
  /** The most chapters the plan sells; past this the plan is a quote. */
  maxChapters: 25,
  /** The fee on sales Frequency sends (bps). Own-audience sales stay 0%, like every plan. */
  networkFeeBps: 200,
  /** Central admins across the whole Network. */
  centralAdmins: 10,
  /** Resonance matches a month, Vera AI's metered depth: five times Collective's 10,000. */
  veraMonthlyMatches: 50_000,
  /** The live Stripe price for the monthly base (network_base_month). Null means quote only. */
  stripePriceId: 'price_1UT3VIPhyalyRPP1avzW5ll0' as string | null,
  /** What a surface says instead of a price button while there is no Stripe price. */
  quoteLabel: 'Talk to us',
  /** The Founding offer (owner 2026-10-20): a year of Network costs nine months instead of ten, first year
   *  only, through the same January 1 as Collective Founding. Applied as a one-time 10% coupon on the
   *  first yearly invoice, so no second price is minted and the renewal is list. */
  foundingYearMonths: 9,
  /** The yearly package (owner 2026-10-20): ten chapters, pay for eight. Yearly only, no Founding stack.
   *  Bought as the base plus seven chapters, less a coupon worth two chapters, so capacity and the billing
   *  page's chapter editor work unchanged. */
  packageChapters: 10,
  packagePaidChapters: 8,
  /** Independent Network (sales-led, ADR-1815): the yearly agreement starts here, plus a one-time setup and onboarding fee. */
  independentYearFromCents: 3_000_000,
  independentSetupCents: 500_000,
  /** Stripe coupons (live account). Founding: 10% off the first yearly invoice, base item only, redeemable
   *  until the Founding end instant. Package: two chapters off every yearly invoice, as an amount. */
  couponFounding: 'network-founding-year',
  couponNonprofitFounding: 'nonprofit-network-founding-year',
  couponPackage: 'network-package-year',
  couponNonprofitPackage: 'nonprofit-network-package-year',
} as const

/** Can a Network be bought through checkout? Only once a Stripe price id exists. PURE. */
export function networkCheckoutOpen(stripePriceId: string | null = NETWORK_PLAN.stripePriceId): boolean {
  return typeof stripePriceId === 'string' && stripePriceId.length > 0
}

/** The monthly Network price for a chapter count: the base plus the per-chapter price from the first
 *  chapter, never less than the included three, and more than 25 chapters is a quote (null). Non profit
 *  swaps both numbers. PURE. */
export function networkMonthlyCents(chapters: number, opts: { nonprofit?: boolean } = {}): number | null {
  const n = Math.max(0, Math.trunc(Number.isFinite(chapters) ? chapters : 0))
  if (n > NETWORK_PLAN.maxChapters) return null
  const base = opts.nonprofit ? NETWORK_PLAN.nonprofitBaseCents : NETWORK_PLAN.baseCents
  const each = opts.nonprofit ? NETWORK_PLAN.nonprofitChapterCents : NETWORK_PLAN.chapterCents
  return base + Math.max(NETWORK_PLAN.includedChapters, n) * each
}

/** The yearly price of the Network package: ten chapters, eight paid, ten months billed. PURE. */
export function networkPackageYearCents(opts: { nonprofit?: boolean } = {}): number {
  const base = opts.nonprofit ? NETWORK_PLAN.nonprofitBaseCents : NETWORK_PLAN.baseCents
  const each = opts.nonprofit ? NETWORK_PLAN.nonprofitChapterCents : NETWORK_PLAN.chapterCents
  return 10 * (base + NETWORK_PLAN.packagePaidChapters * each)
}

/** The first-year Founding price of a Network starting at `chapters` (at least three): nine months of the
 *  monthly total instead of ten. PURE. Null past the 25-chapter ceiling. */
export function networkFoundingYearCents(chapters: number, opts: { nonprofit?: boolean } = {}): number | null {
  const monthly = networkMonthlyCents(chapters, opts)
  return monthly === null ? null : NETWORK_PLAN.foundingYearMonths * monthly
}

// LEGACY -> NEW plan remap (ADR-552). The retired tier names narrow forward at READ time so a Space still
// carrying an old `spaces.plan` label resolves to the right first-class tier (this ships BEFORE any
// backfill). `business` and `nonprofit` are first-class, so they pass through asSpacePlan unchanged:
//   pro | practitioner | partner -> business   (the former paid-entry tiers fold into Business)
//   organization                 -> nonprofit  (the org DB value is renamed to nonprofit, ADR-552 §3)
//   whitelabel                   -> business   (white-label is a Business-depth capability, not a tier)
// Any unknown label -> free (default-deny). Safe because no prod row uses these legacy labels.
const LEGACY_PLAN_REMAP: Record<string, SpacePlan> = {
  pro: 'business',
  practitioner: 'business',
  partner: 'business',
  organization: 'nonprofit',
  // white-label is now the Independent tier (ADR-811 un-folds it from Business).
  whitelabel: 'independent',
}

/** Narrow an arbitrary string (e.g. the raw `spaces.plan`) to a known SpacePlan, defaulting to 'free'
 *  for null/unknown values (default-deny: an unrecognized plan grants nothing). TOLERANT of the OLD
 *  labels during the transition window: pro/practitioner/partner/whitelabel narrow to 'business' and
 *  organization narrows to 'nonprofit' so a Space still carrying a legacy label resolves to the right
 *  tier. See LEGACY_PLAN_REMAP. ('business'/'nonprofit' are first-class, so they pass through unchanged.) */
export function asSpacePlan(raw: string | null | undefined): SpacePlan {
  const v = raw ?? ''
  if ((SPACE_PLANS as readonly string[]).includes(v)) return v as SpacePlan
  return LEGACY_PLAN_REMAP[v] ?? 'free'
}

/** Is this label a Space PLAN label (a current one OR a legacy one in the transition window)? Used to
 *  distinguish the plan ladder from the personal tier ladder when inferring a gate's axis. PURE. */
export function isSpacePlanLabel(raw: string | null | undefined): boolean {
  const v = raw ?? ''
  return (SPACE_PLANS as readonly string[]).includes(v) || v in LEGACY_PLAN_REMAP
}

// ── Business tier depth + the sole metered add-on (ADR-552, folding ADR-472) ───────────────────────
// Every paid tool folds into the SINGLE paid tier depth (Business); AI Engine stays the SOLE metered
// add-on. The keys here are the EXISTING `spaces.entitlements` capability keys the readers already gate
// on (e.g. 'crm', 'email', 'crm.resonance'); a tier/add-on grant is one key, never a schema change.
//
// THE DEPTH LADDER (ADR-811). The former `pro`/`practitioner` depth (['crm', 'crm.playbooks']) folds INTO
// Business (no regression). Business = the run-your-practice depth: CRM, governed playbooks, email,
// reporting, and your own website. COLLECTIVE adds the scale + collaboration tools (automation,
// multi-pipeline, team); INDEPENDENT adds white-label branding. Non Profit grants the COLLECTIVE set. The
// resonance DEPTH (crm.resonance / crm.resonance_ai) is the AI Engine METERED add-on, in NO tier base.

/** Business tier depth keys (ADR-811) = the run-your-practice depth: CRM, governed playbooks, email,
 *  reporting, and the multi-page website. Collective + Independent EXTEND this set (below); Non Profit
 *  grants the Collective set. Free grants nothing. The former Pro core (['crm', 'crm.playbooks']) folds
 *  in here so a former practitioner does not regress.
 *
 *  `space_full_website` (the multi-page profile / full website upsell) rides this set so a paid tier
 *  actually GRANTS it (ADR-782). It is enforced by a PURE default-deny read (spaceCanUseFullWebsite),
 *  NOT the billing-latent featureAllowed seam, so it stays locked for free Spaces regardless of
 *  billingLive; being in the plan depth is the ONLY way a Business/Nonprofit Space ever unlocks it.
 *  Kept in lock-step with SPACE_FULL_WEBSITE_KEY (lib/spaces/entitlements.ts). */
// Email identity is independent of the website custom-domain add-on.
export const SPACE_EMAIL_CUSTOM_IDENTITY_KEY = 'space_email_custom_identity' as const

export const BUSINESS_DEPTH_ENTITLEMENT_KEYS: readonly string[] = [
  SPACE_EMAIL_CUSTOM_IDENTITY_KEY,
  'crm',
  'crm.playbooks',
  'email',
  'reporting',
  'space_full_website',
  'automation',
  'multi_pipeline',
  'team',
  // Programs on Channels (ADR-864/865): running a Program is paid-Space depth.
  // While billing is OFF the seam stays permissive (the ADR-370 invariant); the
  // one-Program-per-Space unique index caps creation in the meantime.
  'program',
  // Resonance (matches and next best actions) rides every paid plan since the Vera AI add-on left sale
  // (owner ruling 2026-12-12, LIVE-3670: Vera is included, fair use, on every paid plan; every tool in every
  // paid plan). It is free graph math, guarded by the AI money caps, never a meter a person pays for.
  'crm.resonance',
  'crm.resonance_ai',
]

/** The keys that SELL or BRAND, never part of a Crew Space's tools: your own sending identity and your
 *  own domain. Selling itself is not a key at all (the payments gate reads the plan), so a Crew Space,
 *  which keeps plan `free`, never sells whatever its keys say. */
const CREW_SPACE_EXCLUDED_KEYS: ReadonlySet<string> = new Set([SPACE_EMAIL_CUSTOM_IDENTITY_KEY, 'custom_domain'])

/** CREW SPACE TOOLS (LIVE-2901, R8, owner ruling 2026-12-02). A Space owned by a member who pays for
 *  Crew gets every leadership and management tool (CRM, playbooks, email campaigns, reporting,
 *  automations, the multi-page website, team roles, multiple pipelines, Programs): the Business depth
 *  minus anything that sells or brands. It is NOT a plan. The Space keeps `plan = 'free'`, so every
 *  meter stays at the free Space size and the payments gate keeps selling off with no change. Written
 *  to the `entitlements.crew` namespace by syncCrewSpaceEntitlements (lib/pricing/crew-space-sync.ts)
 *  and read only while CREW_SPACE_TOOLS is on (lib/spaces/entitlements.ts). */
export const CREW_SPACE_ENTITLEMENT_KEYS: readonly string[] = BUSINESS_DEPTH_ENTITLEMENT_KEYS.filter(
  (key) => !CREW_SPACE_EXCLUDED_KEYS.has(key),
)

/** Collective depth (ADR-1709): the Business depth (Vera and Resonance included since LIVE-3670) plus the
 *  custom domain. Collective-only features (member Spaces, the network home) gate on the plan rank, not on a
 *  key here. Non Profit Collective grants the same set. */
export const COLLECTIVE_DEPTH_ENTITLEMENT_KEYS: readonly string[] = [
  ...BUSINESS_DEPTH_ENTITLEMENT_KEYS,
  // Custom domain (owner ruling 2026-10-06, LIVE-821): a paid add-on on Business, included here so the
  // step up to Collective carries it, the same way Vera AI rides along.
  'custom_domain',
]

/** Network depth (SCAN-956): the Collective depth, Vera AI and the custom domain included. Network-only
 *  features (chapters, central admins) gate on the plan rank, not on a key here. */
const NETWORK_DEPTH_ENTITLEMENT_KEYS: readonly string[] = COLLECTIVE_DEPTH_ENTITLEMENT_KEYS

/** Independent (~$249, white-label, network-disconnected) depth = Business depth PLUS branding
 *  (`whitelabel`). White-label is UN-FOLDED from Business (ADR-811) into this standalone tier only. */
export const INDEPENDENT_DEPTH_ENTITLEMENT_KEYS: readonly string[] = [
  ...BUSINESS_DEPTH_ENTITLEMENT_KEYS,
  'whitelabel',
  // Independent has always sold "your own brand + custom domain" (ADR-811), so the domain stays
  // included in its depth when Business starts paying for it as an add-on (LIVE-821).
  'custom_domain',
]

/** The paid ADD-ON(S) -> the entitlement keys each turns on (ADR-472 §1b). Vera AI is usage-priced
 *  and sold on Business; the custom domain add-on (owner ruling 2026-10-06, LIVE-821) is a flat
 *  monthly add-on on Business. Collective includes both (its depth carries their keys), and
 *  Independent includes the domain. Marketing / Team / Branding are GONE as add-ons (folded into
 *  Business depth). */
export const ADDON_ENTITLEMENT_KEYS = {
  ai: ['crm.resonance', 'crm.resonance_ai'],
  custom_domain: ['custom_domain'],
} as const

/** The metered add-on item keys (the toggles a Space can turn on independently of its tier). */
export type AddonKey = keyof typeof ADDON_ENTITLEMENT_KEYS

/** The add-on item keys, for iteration / validation: `ai` and `custom_domain` (LIVE-821). */
export const ADDON_KEYS = Object.keys(ADDON_ENTITLEMENT_KEYS) as readonly AddonKey[]

/** The add-ons a NEW checkout may buy (owner ruling 2026-12-12, LIVE-3670): the custom domain only. Vera AI
 *  left sale: Vera is included, fair use, on every paid plan, and its Resonance keys ride the Business depth.
 *  `ai` stays a known AddonKey so a Space that already bought it keeps billing and keeps its keys until it
 *  cancels; nothing new is ever sold on it. */
export const ADDONS_ON_SALE: readonly AddonKey[] = ['custom_domain']

/** Can a new checkout add this add-on? PURE. */
export function addonOnSale(addon: AddonKey): boolean {
  return ADDONS_ON_SALE.includes(addon)
}

/** Narrow an arbitrary value to a known add-on key, or null (default-deny). PURE. */
export function asAddonKey(raw: string | null | undefined): AddonKey | null {
  return (ADDON_KEYS as readonly string[]).includes(raw ?? '') ? (raw as AddonKey) : null
}

/** Compute the full entitlement key set for a base tier unioned with a set of active add-ons. PURE.
 *  The dedup keeps the result a clean set (the resolver writes each as `true`). Used by setSpaceAddons:
 *  the tier writes its full depth set, the active AI add-on layers its resonance keys on top. */
export function planKeysWithAddons(plan: SpacePlan, addons: readonly AddonKey[]): readonly string[] {
  const set = new Set<string>(BASE_PLAN_KEYS[plan] ?? [])
  for (const addon of addons) {
    const key = asAddonKey(addon)
    if (!key) continue
    for (const k of ADDON_ENTITLEMENT_KEYS[key]) set.add(k)
  }
  return [...set]
}

/** Does a Space serve its own custom domain (owner ruling 2026-10-06, LIVE-821)? PURE. Collective and
 *  Non Profit Collective include it, Independent always has, and Business or Non Profit holds it
 *  while the custom domain add-on is active (Non Profit buys add-ons too, owner ruling 2026-10-06 22:37). Free never does. Read the same way Collective includes
 *  Vera AI: the plan depth plus the active add-ons, through planKeysWithAddons. */
export function spaceHasCustomDomain(
  plan: SpacePlan | string | null | undefined,
  addons: readonly (AddonKey | string)[],
): boolean {
  const tier = asSpacePlan(plan)
  if (tier === 'free') return false // an add-on rides a paid plan; a lapsed plan never keeps it
  const active = addons.map((a) => asAddonKey(a)).filter((a): a is AddonKey => a !== null)
  return planKeysWithAddons(tier, active).includes('custom_domain')
}

// The tier depth sets (no add-ons), the seed for the tier map below. free = nothing; business /
// nonprofit = the SAME full depth (Business depth set). ADR-552 collapsed the ladder to two paid tiers
// that are identical at the key level; Nonprofit's difference is price + verification, not entitlements.
const BASE_PLAN_KEYS: Record<SpacePlan, readonly string[]> = {
  free: [],
  business: BUSINESS_DEPTH_ENTITLEMENT_KEYS,
  nonprofit: BUSINESS_DEPTH_ENTITLEMENT_KEYS,
  independent: INDEPENDENT_DEPTH_ENTITLEMENT_KEYS,
  collective: COLLECTIVE_DEPTH_ENTITLEMENT_KEYS,
  nonprofit_collective: COLLECTIVE_DEPTH_ENTITLEMENT_KEYS,
  network: NETWORK_DEPTH_ENTITLEMENT_KEYS,
}

// The tier -> entitlement-keys map (ADR-552). Each tier grants the keys its BASE depth unlocks; the
// resolver writes them into `entitlements.billing` (set-to-target). free = nothing. business / nonprofit
// = the full Business depth (marketing + team + branding folded in).
//
// AI-DEPTH note: crm.playbooks, crm.resonance and crm.resonance_ai ride the Business depth (Resonance since
// LIVE-3670, when the Vera AI add-on left sale); a Space that already holds the old add-on keeps its keys. The free wedge (Today
// suggest-only + summaries + read-only scoring) is NEVER a key here, every Space gets it (fail-closed in
// spaceAiDepth). crm.autonomy (Phase 3) is a per-Space DIAL, deliberately NOT in any map.
const PLAN_ENTITLEMENT_KEYS: Record<SpacePlan, readonly string[]> = {
  free: [],
  business: BUSINESS_DEPTH_ENTITLEMENT_KEYS,
  nonprofit: BUSINESS_DEPTH_ENTITLEMENT_KEYS,
  independent: INDEPENDENT_DEPTH_ENTITLEMENT_KEYS,
  collective: COLLECTIVE_DEPTH_ENTITLEMENT_KEYS,
  nonprofit_collective: COLLECTIVE_DEPTH_ENTITLEMENT_KEYS,
  network: NETWORK_DEPTH_ENTITLEMENT_KEYS,
}

/** The `spaces.entitlements.billing` keys a tier unlocks (base tier only, no add-ons; code source of
 *  truth). PURE, returns the set of keys to flip `true`. An unknown tier returns none (default-deny). */
export function planEntitlementKeys(plan: SpacePlan): readonly string[] {
  return PLAN_ENTITLEMENT_KEYS[plan] ?? []
}

/** The default billing `{ key: true }` map a plan grants (base plan only). The blob shape
 *  `spaceBillingEntitlements` reads. PURE. */
export function planEntitlements(plan: SpacePlan): Record<string, boolean> {
  const out: Record<string, boolean> = {}
  for (const key of planEntitlementKeys(plan)) out[key] = true
  return out
}

/** The CANONICAL set of every billing-managed entitlement key, the UNION of every key any tier OR the
 *  AI add-on can grant. The migration + the resolver agree on which keys belong in the billing namespace
 *  via this list. It MUST stay the full union (every marketing/team/branding/crm key from the tier depth
 *  sets + the AI resonance keys) so the migration/union reader still covers every key, even though
 *  marketing/team/branding are no longer add-ons (they now ride the Business depth set). PURE.
 *  (crm.autonomy is NOT here: it is a per-Space dial, top-level only.) */
export const BILLING_MANAGED_KEYS: readonly string[] = (() => {
  // Independent depth is the SUPERSET of every tier's keys (crm/playbooks + email + reporting +
  // full-website + automation/multi_pipeline/team + whitelabel), so it is the full tier-side union.
  const set = new Set<string>(INDEPENDENT_DEPTH_ENTITLEMENT_KEYS)
  for (const addon of ADDON_KEYS) for (const k of ADDON_ENTITLEMENT_KEYS[addon]) set.add(k) // + the AI resonance keys
  return [...set]
})()

/** Which metered add-ons a Space currently HOLDS, inferred from its effective entitlement set
 *  (ADR-472). PURE: pass a predicate that answers "does the Space have entitlement key X" (e.g. a
 *  closure over spaceHasEntitlement). An add-on counts as held when EVERY one of its entitlement keys is
 *  granted, so a partial hand-grant of a single key does not flip the whole add-on on. Used by the
 *  picker to pre-select the AI add-on a Space already runs. (Only `ai` is an add-on now; the former
 *  marketing/team/branding are tier depth, never reported here.) */
export function addonsHeldBy(hasEntitlement: (key: string) => boolean): AddonKey[] {
  const out: AddonKey[] = []
  for (const addon of ADDON_KEYS) {
    const keys = ADDON_ENTITLEMENT_KEYS[addon]
    if (keys.length > 0 && keys.every((k) => hasEntitlement(k))) out.push(addon)
  }
  return out
}
