import 'server-only'
// THE SERVER SIDE OF A QUICK BUILDER DRAFT (SCAN-1368, owner 2026-11-29 "Yes, save and remind"). The hold cookie
// (./hold.ts) only lives in the browser that built the draft, so a sign-in link opened anywhere else found nothing. Now
// claimFeatureWithEmail also keeps the draft here under the address the visitor typed, and the finish route, once they
// are signed in on ANY browser with that address, finds it. The reminders link to the finish route.
//
//   saveFeatureDraft          the draft under the address and builder: one open row per (address, feature), updated
//                             in place by a second claim. False on any failure (the hold cookie still carries the
//                             draft in the same browser, so a failed save never stops the claim).
//   readOpenFeatureDraft      the open draft for the signed-in session's own address and a builder, or null (a half
//                             typed one only with { partial: true }, for the builder page to refill).
//   markFeatureDraftFinished  the draft became the real feature, so the reminders stop. Idempotent.
//   unsubscribeFeatureDrafts  no more reminders for the address a reminder's signed link carries.
//
// THE LINK TOKEN (the reminders' unsubscribe link only) is the row id (32 hex) plus 16 hex of an HMAC over it, the shape
// of a Create a Space draft link (lib/create-space/draft-io.ts) under its own label, so one never opens the other.
//
// Every write goes through the admin client (both tables are service-role only, scripts/rls-deny-all.txt) and every
// read or update is bound to one address: the session's own, or the one the signed link's row carries.

import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Json } from '@/lib/database.types'
import { signingSecret } from '@/lib/signing-secret'
import { createAdminClient } from '@/lib/supabase/admin'
import { isValidTimeZone } from '@/lib/time/zone'
import type { FeatureId } from './catalog'
import { cleanDraft, missingField, type FeatureDraft } from './draft'

const TABLE = 'feature_drafts'

const LINK_RE = /^([0-9a-f]{32})([0-9a-f]{16})$/
const linkSecret = () => signingSecret('feature-drafts', ['FEATURE_DRAFT_SECRET', 'CREATE_SPACE_DRAFT_SECRET', 'UNSUBSCRIBE_SECRET'])
const linkSig = (idHex: string) => createHmac('sha256', linkSecret()).update(`feature-draft:${idHex}`).digest('hex').slice(0, 16)
const uuidOf = (hex: string) => `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`

/** The link token for a row, as the sign-in link and the reminder emails carry it. */
export function featureDraftLink(id: string): string {
  const hex = id.replace(/-/g, '').toLowerCase()
  return `${hex}${linkSig(hex)}`
}

/** The row id a well-signed link opens, or null. Pure: no database. */
function idOfLink(token: unknown): string | null {
  if (typeof token !== 'string') return null
  const m = LINK_RE.exec(token)
  if (!m) return null
  try {
    return timingSafeEqual(Buffer.from(linkSig(m[1]), 'hex'), Buffer.from(m[2], 'hex')) ? uuidOf(m[1]) : null
  } catch {
    return null
  }
}

/** True for a well-signed quick builder draft link. */
export function isFeatureDraftLink(token: unknown): token is string {
  return idOfLink(token) !== null
}

interface SaveFeatureDraftInput {
  feature: FeatureId
  email: string
  draft: FeatureDraft
  tz: string | null
}

/** Keep the draft. False when the write failed. */
export async function saveFeatureDraft(input: SaveFeatureDraftInput): Promise<boolean> {
  const email = input.email.trim().toLowerCase()
  if (!email) return false
  const row = {
    email,
    feature: input.feature,
    draft: JSON.parse(JSON.stringify(cleanDraft(input.feature, input.draft))) as Json,
    tz: isValidTimeZone(input.tz) ? input.tz : null,
    saved_at: new Date().toISOString(),
    purge_after: new Date(Date.now() + 30 * 86_400_000).toISOString(),
  }
  try {
    const db = createAdminClient()
    const { data: open } = await db.from(TABLE).select('id, tz').eq('email', email).eq('feature', input.feature).is('finished_at', null).maybeSingle()
    if (open) {
      // A claim from a browser that could not say its zone keeps the zone an earlier claim gave.
      const { error } = await db.from(TABLE).update({ ...row, tz: row.tz ?? open.tz }).eq('id', open.id)
      return !error
    }
    const { error } = await db.from(TABLE).insert(row)
    return !error
  } catch {
    return false
  }
}

/** The open draft an address has for a builder, or null. The finish route asks this for the SIGNED-IN session's own
 *  address only, so a draft is only ever saved into the account of the person whose address it was claimed under. */
export async function readOpenFeatureDraft(email: string, feature: FeatureId, opts: { partial?: boolean } = {}): Promise<FeatureDraft | null> {
  const address = email.trim().toLowerCase()
  if (!address) return null
  try {
    const { data } = await createAdminClient().from(TABLE).select('draft').eq('email', address).eq('feature', feature).is('finished_at', null).maybeSingle()
    if (!data) return null
    const draft = cleanDraft(feature, data.draft)
    // A draft saved part way (saveFeatureDraftForLater) is only read back as such when the caller asks: the builder
    // page refills its fields from it; the finish route only ever saves a whole one.
    if (opts.partial) return Object.values(draft).some((v) => v) ? draft : null
    return missingField(feature, draft) ? null : draft
  } catch {
    return null
  }
}

/** The draft became the real feature: stamp the open row for the address and builder so the reminders stop. */
export async function markFeatureDraftFinished(email: string, feature: FeatureId): Promise<void> {
  try {
    await createAdminClient().from(TABLE).update({ finished_at: new Date().toISOString() }).eq('email', email.trim().toLowerCase()).eq('feature', feature).is('finished_at', null)
  } catch {
    /* best-effort: the build is saved either way */
  }
}

/** No more reminders for the address the link's row carries: every draft under it is stamped. Whether it opened one. */
export async function unsubscribeFeatureDrafts(token: unknown): Promise<boolean> {
  const id = idOfLink(token)
  if (!id) return false
  try {
    const db = createAdminClient()
    const { data } = await db.from(TABLE).select('email').eq('id', id).maybeSingle()
    if (!data) return false
    const { error } = await db.from(TABLE).update({ unsubscribed_at: new Date().toISOString() }).eq('email', data.email).is('unsubscribed_at', null)
    return !error
  } catch {
    return false
  }
}
