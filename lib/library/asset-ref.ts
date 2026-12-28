// ─────────────────────────────────────────────────────────────────────────────
// THE ASSETFIELD SEAM (PROG-D2, ADR-1130) — how a block document references a
// Loom asset instead of memorising a URL.
//
// PURE + framework-independent (no React / Next / Supabase), like ingest.ts and
// search-rank.ts, so the picker fields, the render walk, the SEO extractor and
// the server-side URL refresh all import the SAME contract.
//
// The shape (docs/LIBRARY.md §Best-practice architecture):
//
//   { assetId: '<library_assets.id>', url: '<cached CDN url>' }
//
//   • `assetId` is the REFERENCE — it survives an edit that re-points the live
//     asset at a new storage object (D3's version-on-edit), powers the usage
//     index (D4) and global swap.
//   • `url` is the DENORMALISED CACHE — the last URL the reference resolved to.
//     It is what renders when nothing re-resolves (a build without credentials,
//     a deleted asset, the editor canvas), so a document NEVER goes blank
//     because the library was unreachable. Fail-open to the cache, always.
//
// LEGACY STRINGS STAY LEGAL FOREVER. Every reader accepts `string | AssetRef`;
// a plain URL string is simply a reference-less value. That is what makes this
// a seam rather than a migration: no stored document needs rewriting (measured
// against the live database 2026-08-25 — zero block documents store a
// site-media URL; see ADR-1130), and any surface not yet writing refs keeps
// working unchanged.
// ─────────────────────────────────────────────────────────────────────────────

/** A block-stored reference to a Loom asset: the id plus the cached CDN URL. */
export type AssetRef = {
  assetId: string
  url: string
  /** Optional alt text captured at pick time (the asset's own alt, if any). */
  alt?: string
}

/** An image value as stored in a block document: a legacy URL string or a reference. */
export type AssetValue = string | AssetRef

/** True when `value` is an AssetRef-shaped object (both keys present and non-empty).
 *  Deliberately conservative: an object missing either key is NOT a ref, so an
 *  unrelated `{ url }` config blob never gets rewritten by the walk below. */
export function isAssetRef(value: unknown): value is AssetRef {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const v = value as Record<string, unknown>
  return typeof v.assetId === 'string' && v.assetId.length > 0 && typeof v.url === 'string'
}

/** The renderable URL of a stored image value: a string passes through, a ref
 *  yields its cached URL, anything else is ''. The ONE read every consumer uses. */
export function assetRefUrl(value: unknown): string {
  if (typeof value === 'string') return value
  if (isAssetRef(value)) return value.url
  return ''
}

/** The referenced asset id, or null for a legacy string / empty value. */
export function assetRefId(value: unknown): string | null {
  return isAssetRef(value) ? value.assetId : null
}

/** What a picker hands back for one chosen asset: the public URL, plus the library row's id when the
 *  choice HAS a row (a house site icon does not). Declared structurally so this pure module never
 *  imports the picker component; `LoomAssetPick` is assignable to it. */
export type AssetPick = { url: string; assetId?: string; alt?: string | null }

/** The value a picker consumer STORES for one pick (ADR-1253): the reference when the pick carries an
 *  asset id, otherwise the bare URL every reader already accepts. The ONE mapping, so a control cannot
 *  half-adopt the seam by keeping the url and dropping the id.
 *
 *  `alt` is deliberately NOT folded into the ref here. On both block systems a photo's alt is its own
 *  authored field beside the image (the operator writes it in the popup / rail and the renderer reads
 *  it there), so copying the asset's alt into the value would give one photo two alts that drift. */
export function assetValueFromPick(pick: AssetPick): AssetValue {
  return pick.assetId ? { assetId: pick.assetId, url: pick.url } : pick.url
}

// ── The field transport (PROG-CAL14) ─────────────────────────────────────────

/** UUID shape: the only asset ids the transport below accepts, and the only ones the refresh will
 *  query. A stored document is author-controlled data; filtering here means one malformed id cannot
 *  fail the whole `.in()` batch (fail-open would then skip EVERY ref on the page). */
const ASSET_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * ONE AssetRef as a single string, for a surface whose field values ARE strings.
 *
 * The rail carries every field value as one string (components/admin/rail/rail-field-value.ts:
 * a FormData is strings and the autosave form reads its own snapshot back), so an `asset` field
 * cannot hand its control an object. It hands it `"<assetId> <url>"`: the reference first, the
 * cached url after the one space. A url has no space in it, and `assetRefFromField` refuses one
 * that does, so the round trip is lossless.
 *
 * Empty string means nothing is chosen. PURE and total, and the inverse of `assetRefFromField`,
 * so a control cannot half-adopt the seam by keeping the url and dropping the id (ADR-1253).
 */
export function assetRefToField(ref: AssetRef | null | undefined): string {
  if (!ref || !ref.assetId || !ref.url) return ''
  return `${ref.assetId} ${ref.url}`
}

/**
 * The transport read back as a reference, or null when the string carries no usable one. A value
 * that is not a well-formed id and an http(s) url is REFUSED rather than half-parsed: a stored id
 * that points at nothing is the one thing the usage index and safe delete cannot survive.
 */
export function assetRefFromField(raw: string | null | undefined): AssetRef | null {
  const text = (raw ?? '').trim()
  const gap = text.indexOf(' ')
  if (gap <= 0) return null
  const assetId = text.slice(0, gap)
  const url = text.slice(gap + 1).trim()
  if (!ASSET_ID_RE.test(assetId)) return null
  if (!/^https?:\/\//i.test(url) || /\s/.test(url)) return null
  return { assetId, url }
}

// A React element must never be walked (its props are not ours) — same guard the
// BlockRender walk uses.
function isReactElement(value: object): boolean {
  return '$$typeof' in value
}

/**
 * Deep-replace every AssetRef in `value` with its cached URL string, so block
 * renderers keep receiving the plain strings they have always received.
 * IDENTITY-PRESERVING: returns the ORIGINAL value (same reference) when nothing
 * inside changed, so React memoisation and the BlockRender parity contract see
 * no difference on documents that carry no refs.
 */
export function deepResolveAssetRefs(value: unknown): unknown {
  if (isAssetRef(value)) return value.url
  if (!value || typeof value !== 'object') return value
  if (isReactElement(value)) return value
  if (Array.isArray(value)) {
    let changed = false
    const next = value.map((el) => {
      const out = deepResolveAssetRefs(el)
      if (out !== el) changed = true
      return out
    })
    return changed ? next : value
  }
  let changed = false
  const next: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const out = deepResolveAssetRefs(v)
    if (out !== v) changed = true
    next[k] = out
  }
  return changed ? next : value
}

/** Every distinct, well-formed asset id referenced anywhere in `value`. */
export function collectAssetRefIds(value: unknown, into: Set<string> = new Set()): Set<string> {
  if (isAssetRef(value)) {
    if (ASSET_ID_RE.test(value.assetId)) into.add(value.assetId)
    return into
  }
  if (!value || typeof value !== 'object') return into
  if (isReactElement(value)) return into
  if (Array.isArray(value)) {
    for (const el of value) collectAssetRefIds(el, into)
    return into
  }
  for (const v of Object.values(value as Record<string, unknown>)) collectAssetRefIds(v, into)
  return into
}

/**
 * Re-point every ref's cached URL at the CURRENT url for its asset id, leaving
 * refs whose asset is missing from the map (deleted, unreadable, not yet
 * resolved) exactly as cached — fail-open. Identity-preserving like
 * deepResolveAssetRefs, so an all-fresh document round-trips unchanged.
 */
export function applyAssetUrls(value: unknown, urlById: ReadonlyMap<string, string>): unknown {
  if (isAssetRef(value)) {
    const current = urlById.get(value.assetId)
    if (!current || current === value.url) return value
    return { ...value, url: current }
  }
  if (!value || typeof value !== 'object') return value
  if (isReactElement(value)) return value
  if (Array.isArray(value)) {
    let changed = false
    const next = value.map((el) => {
      const out = applyAssetUrls(el, urlById)
      if (out !== el) changed = true
      return out
    })
    return changed ? next : value
  }
  let changed = false
  const next: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k === '__proto__') continue // prototype pollution (SEC-055)
    const out = applyAssetUrls(v, urlById)
    if (out !== v) changed = true
    next[k] = out
  }
  return changed ? next : value
}

// ── Global swap (PROG-D4's remainder, LIVE-451, ADR-1560) ────────────────────

/** What a swap re-points a ref TO: the new asset's id and its CURRENT url, so the cache a
 *  rewritten ref carries is fresh on the day it is written (a stale one would render the old
 *  picture until the next refresh). */
export type AssetSwapTarget = { assetId: string; url: string }

/**
 * Deep-rewrite every AssetRef whose `assetId` is `fromId` so it references `to` instead, and say
 * how many were rewritten. Every OTHER value is returned as-is: a ref to any other asset, a legacy
 * URL string, an unrelated `{ url }` config blob (isAssetRef refuses it), a ref's own `alt`. That
 * is the whole safety property of a global swap: asset A becomes asset B, and asset C is not
 * touched. Identity-preserving like applyAssetUrls, so a document without a ref to `fromId` comes
 * back as the same object and a caller can skip the write.
 */
export function swapAssetRefs(
  value: unknown,
  fromId: string,
  to: AssetSwapTarget,
): { value: unknown; swapped: number } {
  const tally = { n: 0 }
  const out = swapWalk(value, fromId, to, tally)
  return { value: out, swapped: tally.n }
}

function swapWalk(value: unknown, fromId: string, to: AssetSwapTarget, tally: { n: number }): unknown {
  if (isAssetRef(value)) {
    if (value.assetId !== fromId) return value
    tally.n += 1
    return { ...value, assetId: to.assetId, url: to.url }
  }
  if (!value || typeof value !== 'object') return value
  if (isReactElement(value)) return value
  if (Array.isArray(value)) {
    let changed = false
    const next = value.map((el) => {
      const out = swapWalk(el, fromId, to, tally)
      if (out !== el) changed = true
      return out
    })
    return changed ? next : value
  }
  let changed = false
  const next: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const out = swapWalk(v, fromId, to, tally)
    if (out !== v) changed = true
    next[k] = out
  }
  return changed ? next : value
}
