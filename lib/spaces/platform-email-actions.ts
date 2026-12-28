'use server'
// EMAIL-201: the CRM's "Message Member" door into the Email app. With the app on for the root Space, a message to
// one member is a Frequency email to `profile:<id>` written in the one writer and sent the platform way (EMAIL-200).
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { writerGate } from '@/lib/outbound/guard'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { rootEmailAppSlug } from '@/lib/spaces/email-app'
import { createSpaceEmailDraft } from '@/lib/spaces/email-drafts'
import { setDraftCampaignSegment } from '@/lib/spaces/campaigns'
import { emailWriteHref } from '@/lib/spaces/email-app-core'
import { startWelcomeDraftAction } from '@/components/admin/crm/welcome-actions'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A new Frequency email to one member, opened in the app's writer. `href: null` when the app is not on for this
 *  viewer, so the caller keeps its own composer. */
export async function startMemberEmailInApp(profileId: string): Promise<ActionResult<{ href: string | null }>> {
  if (!UUID.test(profileId)) return fail('That member could not be found.')
  const gate = await writerGate()
  if (!gate.ok) return fail(gate.error)
  const slug = await rootEmailAppSlug()
  const rootId = slug ? await loadRootSpaceId() : null
  if (!slug || !rootId) return ok({ href: null })
  const created = await createSpaceEmailDraft(rootId)
  if ('error' in created) return created
  const aimed = await setDraftCampaignSegment(rootId, created.data.id, `profile:${profileId}`)
  if ('error' in aimed) return aimed
  return ok({ href: emailWriteHref(slug, { edit: created.data.id }) })
}

/** LIVE-4959: the CRM's personal welcome ("Say hi") in the Email app. The same pre-filled welcome draft the old pop-up
 *  edited (one per staff member per member, a `profiles:<id>` audience), opened in the app's writer. Sending it there
 *  clears the glow, because the roster counts any sent one-member email as the welcome. `href: null` when the app is
 *  not on for this viewer, so the caller keeps the old pop-up. */
export async function startWelcomeInApp(profileId: string): Promise<ActionResult<{ href: string | null }>> {
  if (!UUID.test(profileId)) return fail('That member could not be found.')
  const gate = await writerGate()
  if (!gate.ok) return fail(gate.error)
  const slug = await rootEmailAppSlug()
  if (!slug) return ok({ href: null })
  const draft = await startWelcomeDraftAction(profileId)
  if ('error' in draft) return draft
  return ok({ href: emailWriteHref(slug, { edit: draft.data.id }) })
}
