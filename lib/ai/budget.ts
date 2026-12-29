// Pure cost + budget math for the usage ledger (docs/AI-STRATEGY.md cost levers,
// ADR-041). No I/O — unit-tested. The DB-backed ledger + per-feature caps that
// persist `spentUsd` land with the usage-ledger migration; these are the rules
// it applies.

import { MODEL_PRICES, type ModelTier } from './models'

export interface TokenUsage {
  /** Prompt tokens billed at the full input rate (the UNCACHED remainder once a prefix caches). */
  inputTokens: number
  outputTokens: number
  /** Prompt tokens served from the prompt cache (billed at CACHE_READ_MULTIPLIER of input). */
  cacheReadInputTokens?: number
  /** Prompt tokens written to the prompt cache this call (billed at CACHE_WRITE_MULTIPLIER). */
  cacheCreationInputTokens?: number
}

// Prompt-cache price multipliers against the tier's input rate (ADR-041's caching rule, wired in
// ADR-1287): a cache read costs a tenth of a fresh input token, a 5-minute cache write costs a
// quarter more. These are the published ratios, not per-model figures, so they move with MODEL_PRICES.
export const CACHE_READ_MULTIPLIER = 0.1
export const CACHE_WRITE_MULTIPLIER = 1.25

/** USD cost of a call, from its token usage at the tier's price. Cache reads and writes are priced
 *  at their multipliers; a usage with neither field prices exactly as before. */
export function estimateCostUsd(tier: ModelTier, usage: TokenUsage): number {
  const p = MODEL_PRICES[tier]
  const cached = (usage.cacheReadInputTokens ?? 0) * CACHE_READ_MULTIPLIER
  const written = (usage.cacheCreationInputTokens ?? 0) * CACHE_WRITE_MULTIPLIER
  return ((usage.inputTokens + cached + written) * p.inPerM + usage.outputTokens * p.outPerM) / 1_000_000
}

/** Sum two usages field by field. The cache fields stay absent when neither side carries one, so a
 *  path that never caches keeps the two-field shape every existing test asserts on. */
export function addUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  const out: TokenUsage = { inputTokens: a.inputTokens + b.inputTokens, outputTokens: a.outputTokens + b.outputTokens }
  if (a.cacheReadInputTokens !== undefined || b.cacheReadInputTokens !== undefined) {
    out.cacheReadInputTokens = (a.cacheReadInputTokens ?? 0) + (b.cacheReadInputTokens ?? 0)
  }
  if (a.cacheCreationInputTokens !== undefined || b.cacheCreationInputTokens !== undefined) {
    out.cacheCreationInputTokens = (a.cacheCreationInputTokens ?? 0) + (b.cacheCreationInputTokens ?? 0)
  }
  return out
}

/** The whole prompt, for the ledger: `input_tokens` from the API is the uncached remainder only, so a
 *  turn that hit the cache would read as almost free. The ledger row records what was actually sent. */
export function promptTokensOf(usage: TokenUsage): number {
  return usage.inputTokens + (usage.cacheReadInputTokens ?? 0) + (usage.cacheCreationInputTokens ?? 0)
}

/** Would this call keep a feature at/under its budget cap? Spend is inclusive. */
export function withinBudget(spentUsd: number, projectedUsd: number, capUsd: number): boolean {
  return spentUsd + projectedUsd <= capUsd
}

// Per-feature daily spend caps (USD). A hard ceiling per surface so a runaway
// loop halts itself; tuned conservatively until real usage data exists. EVERY
// feature key that calls recordAiUsage MUST appear here — an unregistered key
// silently inherits the $1 dailyCapFor fallback, which is too loose for an Opus
// path and too tight for a high-volume one. Caps scale with the surface's tier
// (Haiku cheapest, Sonnet mid, Opus priciest) and its expected volume.
export const FEATURE_DAILY_CAP_USD: Record<string, number> = {
  'help-search': 5,
  'demo-palette': 1,
  'website-editor': 1, // Preserve the editor's former dailyCapFor fallback in mandatory admission.
  'campaign-coach': 1,
  'growth-insights': 1,
  'circle-compose': 1,
  'circle-spark': 1,
  // Previously used the $1 fallback; explicit registration preserves those ceilings.
  'social_fuel': 1,
  'crm-brief': 1,
  // The Creator Concierge sorts a creator's reply into one move (haiku, 40 tokens each; LIVE-2670).
  'creator-concierge': 1,
  'crm-import-extract': 1,
  'crm-import-mapping': 1,
  'today': 1,
  'circle-edit': 1,
  'listing-copy': 1,
  'launch-buildout': 1, // Vera's optional polish of a launch draft (Haiku, at most two calls per launch)
  'business-import-demographic': 1,
  'support-draft': 1,
  'feature-posts': 2,
  'connection-scan': 3,        // vision OCR of cards/posters (Sonnet) — the costlier surface
  'connection-assist': 1,      // text-only Vera assist on manual entry (Haiku)
  'room-search': 1,            // semantic search over room history (free embeddings; cap is a safety net)
  'vera-chat': 5,              // Vera's live companion loop (Haiku, high-volume member-facing)
  'vera-chat-anon': 1,         // the same loop for a signed-out visitor, on its own key so it cannot drain members' (SEC-043)
  'journey-review': 3,         // Vera's rank quality gate on member-built Journeys (Opus; low-volume, fail-closed)
  // ── Shared Studio surfaces (ADR-993): one key per generalized capability, not one per entity ──
  'entity-review': 4,          // the pre-publish quality read ANY entity opts into (Sonnet; ~$0.02/read, so ~200 reads/day)
  'entity-cover': 2,           // Recraft cover offered on a review step with no image ($0.04/raster, so 50 covers/day)
  'space-copilot': 2,          // per-Space owner profile drafting (bio/tagline/offering blurb, Haiku)
  // ── Journey builder (member-facing, low-volume authoring) ─────────────────────────────────────
  'journey-spark': 3,          // draft a Journey's identity + weekly arc (Sonnet; structured, on-demand)
  'journey-composition': 4,    // compose a balanced four-Pillar week (Opus; richer reasoning, low-volume)
  'journey-edit': 4,           // apply plain-language edits to a built Journey (Opus; low-volume, fail-safe)
  'journey-slot-coaching': 1,  // one short coaching line per practice slot (Haiku; tiny, on-demand)
  // ── Circle / practice wizards (member-facing, one-shot drafts) ────────────────────────────────
  'circle-create': 1,          // suggest a circle name + about blurb (Haiku; one short draft per start)
  'practice-claim': 1,         // personalize a claimed practice template (Haiku; one short draft)
  // ── Practice builder (member-facing, low-volume authoring; mirrors the Journey builder) ───────
  'practice-spark': 2,         // draft a whole Practice from a few answers (Sonnet; structured, on-demand)
  'practice-edit': 4,          // apply plain-language edits to a built Practice (Opus; low-volume, fail-safe)
  'practice-publish-screen': 1, // advisory pre-publish quality read on one practice (Haiku; operator-triggered, one-shot)
  'practice-curate': 1,        // Vera drafts an empty card hook and tags on one library practice, curator-accepted (Haiku; operator-triggered, LIVE-644)
  'practice-remix': 1,         // three "Remix it" directions when a member opens Remix on a practice (Haiku; one short call per open, LIVE-645)
  'practice-timer': 1,         // Vera picks timer setups for one Practice from a closed catalog, IDs only (Haiku; one short call per ask, LIVE-2396)
  // ── Events (poster scan is Sonnet vision — the costliest of this group) ───────────────────────
  'event-poster-scan': 4,      // vision OCR of an event poster, plus the text assist (Sonnet vision)
  'event-spark': 3,            // draft an event from a few wizard answers or a pasted flyer (Sonnet; structured, on-demand)
  'event-blurb': 2,            // one "why you'd vibe" line per browse (Haiku; cached per day per pairing)
  'whatsapp-import': 5,        // admin dry-run: classify + extract events/housing from a chat export (Sonnet; batched, on-demand)
  // ── Operator / admin + cron surfaces (Haiku, internal) ────────────────────────────────────────
  'poster-observer': 2,        // admin moderation read on flagged poster events (Haiku; low-volume)
  'creator-tips': 2,           // admin creator-coaching analysis (Haiku; low-volume)
  'vera-memory': 3,            // cron memory compression across many members (Haiku; batched volume)
  'vera-dispatch': 2,          // Journey/prompt dispatch copy (Haiku; per-send, budget-gated)
  'studio': 2,                 // Studio recommendation drafting (Haiku; operator-facing)
  'studio-winback': 1,         // lapsed-member win-back draft (Haiku; low-volume, human-approved)
  'email-ask': 1,              // Vera drafts an email from the owner's sentence and the Space's own facts; it opens in the writer (Haiku; EMAIL-152, owner card 2026-12-27)
  'email-paragraph': 1,        // Vera suggests one paragraph in the email designer's Vera tab; the owner taps Use this (Haiku; EMAIL-187, ADR-2044)
  'reply-draft': 1,            // Vera writes a reply in Messages from the thread and the Space's own facts; the owner taps Send (Haiku; EMAIL-160, plan 5.2)
  'infographic-draft': 1,      // Vera lays out the owner's pasted notes as one infographic in the website builder; code checks every number (Haiku; LIVE-4947, owner card 2026-12-28)
  'tell-people': 1,            // Vera writes the first Tell your people note from an event's or product's own facts; the host edits and taps (Haiku; EMAIL-149, owner card 2026-12-27)
  'deal-email': 1,             // Vera drafts a first email on a deal from its project drawer; a person edits and sends it (Sonnet; operator-triggered, LIVE ask 2026-12-02)
  'loom-illustration': 3,      // Vera draws a new Loom card as inline SVG (Sonnet; operator-facing, one-shot)
  'library-search': 1,         // semantic search over the Loom (free gte-small embeddings; cap is a safety net)
  'library-tag': 1,            // Vera names an unnamed Loom image: tags, alt, a category (Haiku vision; ~$0.003/image, the nightly tag-library cron + the Studio drawer, LIVE-587)
  'recraft': 10,               // Recraft image/vector generation + editing ($0.04 raster / $0.08 vector; operator-facing)
  // ── Smart Business Importer (operator-facing, low-volume, per-import USD-capped) ───────────────
  'business-import-extract': 5,  // extract a BusinessProfile from harvested sources (Sonnet; structured, per import)
  'business-import-verify': 8,   // adversarial per-field refuter over commercial facts (Opus; the costliest, gated)
  'business-import-reframe': 3,  // reframe the verified draft in the Frequency voice (Sonnet; P2)
  'seed-compose': 5,             // compose the seeded page into named, grouped sections (Sonnet; one call per seed/re-seed)
  'seed-image-plan': 4,          // vision: read the uploaded photos, pick the hero + categorize (Sonnet vision; per import)
  // ── Classifieds & Housing Seeder (operator-facing, low-volume, per-paste) ─────────────────────
  'listing-seed-extract': 5,     // extract a structured listing from one pasted block (Sonnet; forced tool, per paste)
  // ── Resonance CRM messaging generator (operator-facing, low-volume; drafts a campaign or a sequence) ─
  'messaging-generator': 4,      // draft a campaign email or a multi-step email sequence from the guided flow (Sonnet; forced tool, one call per build)
  // ── Conversation workspace Vera seams (ADR-812; operator-facing, one-shot per thread, Haiku) ──
  'conversation-draft': 2,       // draft a reply for one conversation, dropped into the composer for a human to send (Haiku)
  'conversation-summarize': 1,   // one short summary of a conversation thread (Haiku; on-demand)
  'conversation-triage': 1,      // classify a conversation's priority (Haiku; tiny, on-demand)
  // ── Vera at the calendar (PROG-CAL10; operator-facing, one bounded tool loop per ask) ────────
  'vera-calendar': 3,            // plain-words ask to a list of proposed calendar changes (Sonnet; up to 3 tool rounds per ask)
}

export function dailyCapFor(feature: string, fallbackUsd = 1): number {
  return FEATURE_DAILY_CAP_USD[feature] ?? fallbackUsd
}

// Per-Space daily spend cap (USD). A single Space can spend at most this much per day on a
// space-scoped feature, so no one Space can run up the whole feature's bill (the feature's
// global cap in FEATURE_DAILY_CAP_USD still applies on top). A small fraction of the feature
// cap keeps any one Space well under the surface ceiling; tuned conservatively until real usage
// data exists.
const SPACE_DAILY_CAP_USD = 0.5

/** The per-Space daily cap for a feature: the smaller of a fixed per-Space ceiling and the
 *  feature's own global cap (a Space can never be allowed more than the whole feature). */
export function spaceDailyCapFor(feature: string): number {
  return Math.min(SPACE_DAILY_CAP_USD, dailyCapFor(feature))
}

// GLOBAL daily spend ceiling (USD) across EVERY AI feature combined. A single hard safety net so a
// traffic spike or a runaway loop can never run up more than this much Anthropic spend in one UTC day,
// regardless of the per-feature caps above. Enforced in featureOverBudget (lib/ai/usage.ts), so every
// AI surface is bounded by it. Tuned for a small / solo launch; raise as real usage and revenue grow.
// SCAN-824: the reservation RPC refuses any cap above its own SQL ceiling (`p_global_cap > 25` in
// supabase/migrations/20270346007200_ai_budget_reservations.sql), so raising this alone stops every
// paid AI call. Raise the SQL ceiling in a migration in the same change; budget-ceiling.test.ts checks.
export const GLOBAL_DAILY_CAP_USD = 25
