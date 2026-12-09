// PRIVATE CLAIM DRAFTS (LIVE-3263, owner 2026-12-09: "populate an example event for them with full images,
// description and info. Have it listed as a private claim link"). A FlowWeb build hunt no longer puts an
// organizer's event up for them. It makes a full draft of it that only the claim link opens: visibility
// 'private' (out of search, discover, feeds, the map and the sitemap, and noindexed), no RSVP or tickets,
// their own page credited and linked, their photos shown only inside that private preview. Nothing is public
// until the organizer presses Publish (a claim), and an unclaimed draft is deleted after PRIVATE_DRAFT_DAYS.
//
// The marker lives on the event's `details.private_draft` (no schema change):
//   { expires_at: ISO, images: string[] }
// PURE: no IO, so the webhook, the page, the actions and the nightly sweep share one reading.

const PRIVATE_DRAFT_DAYS = 30
const DAY_MS = 86_400_000
const MAX_IMAGES = 4

interface PrivateDraft {
  expiresAt: string
  images: string[]
}

function obj(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

/** Up to four distinct https image addresses, each a parseable URL under 500 characters. Anything else is
 *  dropped: these come from a page the hunt read, so they are data, never trusted markup. */
export function previewImages(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const v of raw) {
    const s = typeof v === 'string' ? v.trim() : ''
    if (!s || s.length > 500 || !/^https:\/\/\S+$/i.test(s) || !URL.canParse(s) || out.includes(s)) continue
    out.push(s)
    if (out.length >= MAX_IMAGES) break
  }
  return out
}

/** The marker a new private draft carries: when it deletes itself, and the photos its preview shows. */
export function privateDraftMarker(now: Date, images: unknown): { expires_at: string; images: string[] } {
  return { expires_at: new Date(now.getTime() + PRIVATE_DRAFT_DAYS * DAY_MS).toISOString(), images: previewImages(images) }
}

/** The stored marker, or null when the event is not a private draft. */
export function readPrivateDraft(details: unknown): PrivateDraft | null {
  const p = obj(obj(details)?.private_draft)
  if (!p || typeof p.expires_at !== 'string' || Number.isNaN(Date.parse(p.expires_at))) return null
  return { expiresAt: p.expires_at, images: previewImages(p.images) }
}

/** True while the draft may still be opened through its claim link: marked, still private, not yet past
 *  its expiry. A published (claimed) event, or an expired draft, is not a live private draft. */
export function isLivePrivateDraft(details: unknown, visibility: string | null | undefined, now = Date.now()): boolean {
  const p = readPrivateDraft(details)
  return !!p && visibility === 'private' && Date.parse(p.expiresAt) > now
}

/** `details` once the organizer publishes: the private marker goes, their answer is recorded as a yes. */
export function publishedDetails(details: unknown, at: string): Record<string, unknown> {
  const rest = { ...(obj(details) ?? {}) }
  delete rest.private_draft
  return { ...rest, listing: { state: 'consented', at, via: 'publish' } }
}

/** `details` with a private draft's photos removed (the organizer deleted it). Not a private draft: unchanged. */
export function withoutPreviewPhotos(details: unknown): unknown {
  const d = obj(details)
  const p = obj(d?.private_draft)
  return d && p ? { ...d, private_draft: { ...p, images: [] } } : details
}
