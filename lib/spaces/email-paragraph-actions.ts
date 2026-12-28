'use server'

// VERA SUGGESTS A PARAGRAPH (EMAIL-187, screen D3 Vera tab; ADR-2044). The one client-callable action behind the
// designer's Vera tab. It sends nothing and saves nothing: it returns one suggested paragraph, which the owner
// may put in the email with Use this. Gated on both switches and on the caller being able to edit this Space.

import { getMyProfileId } from '@/lib/auth'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { envFlag } from '@/lib/env/string'
import { getSpaceById } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { normalizeParagraphAsk, normalizeTone } from '@/lib/ai/email-paragraph-core'

export async function suggestEmailParagraph(
  spaceId: string,
  input: { ask: string; subject: string; current: string; previous?: string | null; tone?: string | null },
): Promise<ActionResult<{ text: string }>> {
  if (!envFlag('EMAIL_VERA_COMPOSE_ENABLED') || !envFlag('EMAIL_DESIGNER_VERA_ENABLED')) return fail('Vera is not writing here yet.')
  const ask = normalizeParagraphAsk(input?.ask)
  if (!ask) return fail('Tell Vera a little more about what to write.')
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in first.')
  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')
  const caps = await getSpaceCapabilities(space, profileId)
  if (!caps.canEditProfile) return fail('You cannot write for this space.')
  const { veraParagraph } = await import('@/lib/ai/email-paragraph')
  const text = await veraParagraph(
    {
      spaceName: space.name,
      ask,
      subject: typeof input.subject === 'string' ? input.subject : '',
      current: typeof input.current === 'string' ? input.current : '',
      previous: typeof input.previous === 'string' ? input.previous : null,
      tone: normalizeTone(input.tone),
    },
    { profileId, spaceId },
  )
  return text ? ok({ text }) : fail('Vera could not write that just now. Your words are unchanged.')
}
