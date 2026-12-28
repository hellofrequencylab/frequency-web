'use server'

// SPACE MEMBER COMPOSER — SERVER actions (the search + send seam for space-member-composer.tsx). The
// space-scoped twin of components/admin/crm/member-composer-actions.ts, with ZERO crossover to the platform
// CRM: no `contacts` search across the whole platform, no resolveSegment, no `campaigns` admin send, no
// approver/writer gate. Instead every action resolves the Space from its SLUG (server-derived, never trusted
// from the client), gates on the SPACE editor (resolveSpaceManageAccess.canManage), reads ONLY this Space's
// own contacts (space_id filter), and sends through the SPACE email seam (sendSpaceEmailDraftToRecipients ->
// sendSpaceCampaign), so the Space kill-switch, daily cap, consent + suppression, per-recipient unsubscribe,
// and outreach_sends ledger all apply.
//
// This is a 'use server' module: the client composer imports only the exported action stubs (RPC), never the
// server-only deps below (admin client / entitlements). Voice canon: no em dashes in any copy.

import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess } from '@/lib/spaces/entitlements'
import { createAdminClient } from '@/lib/supabase/admin'
import { spaceEmailColors } from '@/lib/spaces/email-colors'
import { DEFAULT_EMAIL_COLORS, type EmailColors } from '@/lib/email-studio/render'
import { normalizeEmail, type SpaceRecipient } from '@/lib/spaces/email'
import { createSpaceEmailDraft, sendSpaceEmailDraftAsConversations, setSpaceEmailAudience } from '@/lib/spaces/email-drafts'
import { resolveEmailApp } from '@/lib/spaces/email-app'
import { emailWriteHref } from '@/lib/spaces/email-app-core'
import { ok, fail, isError, type ActionResult } from '@/lib/action-result'
import type { Space } from '@/lib/spaces/types'

/** A hard cap so one composed member message can never resolve an unbounded recipient list in a single send
 *  (the per-Space daily cap in the send seam still applies across calls). */
const MAX_MEMBER_RECIPIENTS = 500

/** One Space-contact search result the composer turns into a removable recipient chip. */
export interface SpaceRecipientOption {
  /** This Space's contact row for the person, so a 1:1 conversation send can find its counterparty. */
  contactId: string
  /** The linked member profile id, or null for a sealed lead. */
  profileId: string | null
  email: string
  displayName: string
}

/** Resolve the Space from its slug and require the caller be a SPACE EDITOR (owner / admin / editor). A staff
 *  janitor PREVIEW (staffViewing) is read-only and is NOT granted send/search here. Fail-closed. */
async function requireSpaceEditorBySlug(
  slug: string,
): Promise<{ ok: true; space: Space } | { ok: false; error: string }> {
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null
  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) return { ok: false, error: 'Space not found.' }
  const { canManage } = await resolveSpaceManageAccess(space, viewerProfileId, caller?.webRole)
  if (!canManage) return { ok: false, error: 'You do not have permission to email members of this space.' }
  return { ok: true, space }
}

/** Map the given emails to their contact id WITHIN this Space (for the ledger / unsubscribe link). Reads the
 *  untyped `contacts` table (space_id + email not fully in the generated types, ADR-246), PINNED to space_id
 *  so a cross-space address never resolves. FAIL-SAFE to an empty map (an unmatched email still sends bare;
 *  the send seam's consent gate decides). */
async function contactIdsByEmail(spaceId: string, emails: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (!spaceId || emails.length === 0) return out
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (col: string, val: string) => {
            in: (col: string, vals: string[]) => Promise<{ data: { id: string; email: string | null }[] | null }>
          }
        }
      }
    }
    const { data } = await db.from('contacts').select('id, email').eq('space_id', spaceId).in('email', emails)
    for (const c of data ?? []) {
      const e = typeof c.email === 'string' ? normalizeEmail(c.email) : ''
      if (e && c.id && !out.has(e)) out.set(e, c.id)
    }
  } catch {
    // fall through to the empty map (fail-safe)
  }
  return out
}

/**
 * Search THIS Space's own contacts to add as recipients (space-editor gated). Matches display name or email,
 * scoped to `space_id = this space` so a Space A caller can never reach Space B's (or the platform's)
 * contacts. Returns up to 8. FAIL-SAFE to [] (an ungated caller or a too-short query gets nothing).
 */
export async function searchSpaceMemberRecipientsAction(
  slug: string,
  query: string,
): Promise<SpaceRecipientOption[]> {
  const gate = await requireSpaceEditorBySlug(slug)
  if (!gate.ok) return []

  // Strip characters that would break the PostgREST or-filter grammar / the ilike pattern, then require a
  // real search term so the search can never resolve to an unbounded match.
  const safe = (query ?? '').replace(/[%_,()\\]/g, ' ').trim()
  if (safe.length < 2) return []
  const like = `%${safe}%`

  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (col: string, val: string) => {
            or: (filter: string) => {
              limit: (
                n: number,
              ) => Promise<{
                data: { id: string; email: string | null; display_name: string | null; profile_id: string | null }[] | null
              }>
            }
          }
        }
      }
    }
    const { data } = await db
      .from('contacts')
      .select('id, email, display_name, profile_id')
      .eq('space_id', gate.space.id)
      .or(`display_name.ilike.${like},email.ilike.${like}`)
      .limit(8)

    return (data ?? [])
      .filter((c) => c.email)
      .map((c) => ({
        contactId: String(c.id),
        profileId: typeof c.profile_id === 'string' && c.profile_id ? c.profile_id : null,
        email: String(c.email),
        displayName: (c.display_name as string)?.trim() || String(c.email),
      }))
  } catch {
    return []
  }
}

/**
 * The Space's OWN email brand palette (spaceEmailColors), so the member composer's body editor + live preview
 * paint in the Space's identity, not the platform amber. Space-editor gated; FAIL-SAFE to the DAWN default
 * palette (so a gate miss simply loses the brand tint, never the editor).
 */
export async function spaceMemberComposerColorsAction(slug: string): Promise<EmailColors> {
  const gate = await requireSpaceEditorBySlug(slug)
  if (!gate.ok) return DEFAULT_EMAIL_COLORS
  return spaceEmailColors(gate.space)
}

/**
 * Send the composed member message NOW as TICKETED CONVERSATIONS (ADR-822, owner ruling: Space emails
 * ride the ticketed system, shared by seat holders). `recipientKeys` are the chip emails; we normalize
 * + de-dupe them and hand them to sendSpaceEmailDraftAsConversations, which compiles the draft's block
 * body with the Space brand palette and opens (or reuses) a SPACE-LANE conversation per recipient via
 * the shared compose primitive — brand-signed, per-conversation Reply-To, the reply threads back into
 * the Space's Conversations workspace where every manager can read, assign, and answer it. The 1:1
 * consent stack applies (contact-lane transactional + per-space topic mute + member lifecycle
 * preference). Returns how many actually went out. FAIL-CLOSED: an empty audience sends to nobody.
 */
export async function sendSpaceMemberMessageAction(
  slug: string,
  input: { campaignId: string; recipientKeys: string[] },
): Promise<ActionResult<{ recipientCount: number }>> {
  const gate = await requireSpaceEditorBySlug(slug)
  if (!gate.ok) return fail(gate.error)
  const { space } = gate

  const campaignId = typeof input?.campaignId === 'string' ? input.campaignId : ''
  if (!campaignId) return fail('Could not find the message draft. Try again.')

  // Normalize + de-dupe the chip emails (fail-safe: junk is dropped, never sent).
  const emails = Array.from(
    new Set(
      (input?.recipientKeys ?? [])
        .filter((k): k is string => typeof k === 'string')
        .map((k) => normalizeEmail(k))
        .filter((e) => e.length > 0),
    ),
  ).slice(0, MAX_MEMBER_RECIPIENTS)
  if (emails.length === 0) return fail('Add at least one recipient.')

  // Resolve each email to its Space contact (the conversation needs a counterparty; the send resolves
  // profile links + consent per recipient itself, lane-pinned).
  const byEmail = await contactIdsByEmail(space.id, emails)
  const recipients: SpaceRecipient[] = emails.map((email) => {
    const contactId = byEmail.get(email)
    return contactId ? { contactId, email } : { email }
  })

  const res = await sendSpaceEmailDraftAsConversations(space.id, campaignId, recipients)
  if (isError(res)) return res
  return ok({ recipientCount: res.data.recipientCount })
}

/** LIVE-4960: the Space CRM's Message member door into the Email app. With the app on for this Space and this
 *  editor, a message to the member is a draft aimed at exactly their contact (a hand-picked audience), opened in
 *  the app's writer; Review sends it the 1:1 way. `href: null` when the app is not on, or the member has no contact
 *  in this Space, so the caller keeps the old composer. */
export async function startSpaceMemberEmailInApp(slug: string, email: string): Promise<ActionResult<{ href: string | null }>> {
  const gate = await requireSpaceEditorBySlug(slug)
  if (!gate.ok) return fail(gate.error)
  const { space } = gate
  const app = await resolveEmailApp(space.slug)
  if (!app || app.locked || app.readOnly) return ok({ href: null })
  const address = normalizeEmail(email)
  if (!address) return ok({ href: null })
  const contactId = (await contactIdsByEmail(space.id, [address])).get(address)
  if (!contactId) return ok({ href: null })
  const created = await createSpaceEmailDraft(space.id)
  if (isError(created)) return created
  const aimed = await setSpaceEmailAudience(space.id, created.data.id, { contacts: [contactId] })
  if (isError(aimed)) return aimed
  return ok({ href: emailWriteHref(space.slug, { edit: created.data.id }) })
}

const CONTACT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** EMAIL-210: the Space CRM roster's Email selected door into the Email app. A draft aimed at exactly the picked
 *  contacts (a hand-picked audience, resolved inside this Space only, so an id from elsewhere reaches nobody), opened
 *  in the app's writer; Review sends it the 1:1 way, with the same consent and caps. `href: null` with a reason when
 *  the app is not open to this editor here (a plan-locked Space reads its lock on the Email page). */
export async function startSpacePickedEmailInApp(
  slug: string,
  contactIds: string[],
): Promise<ActionResult<{ href: string | null; locked: boolean }>> {
  const gate = await requireSpaceEditorBySlug(slug)
  if (!gate.ok) return fail(gate.error)
  const { space } = gate
  const ids = [...new Set(contactIds.filter((id) => CONTACT_ID.test(id)))].slice(0, 200)
  if (ids.length === 0) return fail('Pick at least one person with an email address.')
  const app = await resolveEmailApp(space.slug)
  if (!app || app.readOnly) return ok({ href: null, locked: false })
  if (app.locked) return ok({ href: null, locked: true })
  const created = await createSpaceEmailDraft(space.id)
  if (isError(created)) return created
  const aimed = await setSpaceEmailAudience(space.id, created.data.id, { contacts: ids })
  if (isError(aimed)) return aimed
  return ok({ href: emailWriteHref(space.slug, { edit: created.data.id }), locked: false })
}
