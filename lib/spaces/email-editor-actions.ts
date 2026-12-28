'use server'

// THE EMAIL EDITOR'S OWN ACTIONS (EMAIL-192, canvas D3 / D4 / P3 / P4). Starting an email and listing the events a
// live Event block can show. Words are saved through the one draft save (saveSpaceEmailDraft), tests through the
// one test send and checks through checkSpaceEmailDraft, so every server gate stays where it was. Nothing sends.

import { getMyProfileId } from '@/lib/auth'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { getSpaceById } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { createSpaceEmailDraft, saveSpaceEmailDraft } from '@/lib/spaces/email-drafts'
import { asEmailStart, emailStartDraft } from '@/lib/spaces/email-starts'
import { listSpaceEventSnapshots, type EventCardSnapshot } from '@/lib/email-studio/data-blocks'
import { blocksFromText, editorDoc } from '@/lib/spaces/email-editor-core'

async function canWrite(spaceId: string) {
  const profileId = await getMyProfileId()
  const space = profileId ? await getSpaceById(spaceId) : null
  if (!space) return null
  const caps = await getSpaceCapabilities(space, profileId)
  return caps.canEditProfile ? space : null
}

/** A new email for the editor: blank (the starter heading, text and button) or from one of Home's starts. */
export async function startSpaceEmail(spaceId: string, startRaw?: string | null): Promise<ActionResult<{ id: string }>> {
  const space = await canWrite(spaceId)
  if (!space) return fail('You cannot write emails for this Space.')
  const created = await createSpaceEmailDraft(spaceId)
  if ('error' in created) return created
  const start = asEmailStart(startRaw)
  if (start && start !== 'blank') {
    const first = emailStartDraft(start, space.brandName ?? space.name)
    const blocks = blocksFromText(first.body)
    const saved = await saveSpaceEmailDraft(spaceId, created.data.id, {
      subject: first.subject,
      ...(blocks.length ? { layout: editorDoc([{ nid: 'n0heading00', type: 'heading', content: { text: first.subject } }, ...blocks]) } : {}),
    })
    if (saved.error) return fail(saved.error)
  }
  return ok({ id: created.data.id })
}

export type EditorEvent = EventCardSnapshot & { id: string }

/** The Space's next events, for the Event block's "Which event". Editor gated; empty when it cannot be read. */
export async function listEditorEvents(spaceId: string): Promise<EditorEvent[]> {
  const space = await canWrite(spaceId)
  if (!space) return []
  return listSpaceEventSnapshots(space.id, 12)
}
