'use server'

import type { ActionResult } from '@/lib/action-result'
import type { SpaceCreateRefusal } from '@/lib/pricing/space-limits'
import { getMyProfileId } from '@/lib/auth'
import { discardStagedDraft, saveStagedDraft } from '@/lib/studio/draft-store'
import { createSpace, type CreateSpaceInput } from '@/lib/spaces/provision'
import { postCreateLanding } from '@/lib/spaces/setup'
import { redirect } from 'next/navigation'
import { SETUP_SCOPE } from './space-setup'

// The id from the mounted form is only a stale-tab check. Always address drafts by
// the current session, including after another tab has switched accounts.
export async function saveSetup(expectedId: string, raw: string | null, step: number) {
  const id = await getMyProfileId()
  if (!id || id !== expectedId) return false
  if (raw === null) return discardStagedDraft(id, SETUP_SCOPE)
  if (!raw || typeof raw !== 'string' || raw.length > 5000) return false
  return saveStagedDraft(id, SETUP_SCOPE, {
    step, values: { setup: raw }, route: '/spaces/new', label: 'Create a Space',
  })
}

export async function finishSetup(expectedId: string, input: CreateSpaceInput): Promise<ActionResult<void> | SpaceCreateRefusal> {
  const id = await getMyProfileId()
  if (!id || id !== expectedId) return { error: 'Your account changed. Reload this page to continue.' }
  const result = await createSpace({ ...input, stayOnPage: true })
  if ('error' in result) return result
  if (!result.data) return { error: 'Check your Spaces before trying again.' }
  await discardStagedDraft(id, SETUP_SCOPE)
  redirect(postCreateLanding(input.type, result.data.slug))
}
