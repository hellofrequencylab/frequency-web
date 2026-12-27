'use server'

// VERA DRAFTS AN EMAIL FROM A SENTENCE (EMAIL-152, screens D1 / D2 / P1; ADR-2044). The one client-callable
// action behind "Tell Vera what you want to send". It sends nothing: it asks Vera for a first draft from the
// owner's sentence and this Space's own facts (name, about, next events, re-read on the server), saves it as a
// campaign DRAFT through createSpaceCampaign (same gate, same validation) and returns its id so the writer
// opens it. Gated on the switch and on the caller being able to edit this Space.

import { getMyProfileId } from '@/lib/auth'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { envFlag } from '@/lib/env/string'
import { SITE_URL } from '@/lib/site'
import { getSpaceById } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { createSpaceCampaign } from '@/lib/spaces/campaigns'
import { DEFAULT_EMAIL_TOPIC } from '@/lib/spaces/email-topics'
import { formatEventWhen } from '@/lib/time/zone'
import { normalizeAsk } from '@/lib/ai/email-ask-core'

type Row = Record<string, unknown>

export async function draftEmailFromAsk(spaceId: string, rawAsk: string): Promise<ActionResult<{ id: string }>> {
  if (!envFlag('EMAIL_VERA_COMPOSE_ENABLED')) return fail('Vera is not writing emails yet.')
  const ask = normalizeAsk(rawAsk)
  if (!ask) return fail('Tell Vera a little more about what to send.')
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in first.')
  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')
  const caps = await getSpaceCapabilities(space, profileId)
  if (!caps.canEditProfile) return fail('You cannot write for this space.')

  // The Space's next three events it hosts, read as the caller (RLS applies). No address is read.
  let events: { title: string; when: string | null; url: string }[] = []
  try {
    const { createClient } = await import('@/lib/supabase/server')
    const db = (await createClient()) as unknown as {
      from: (t: 'events') => {
        select: (c: string) => {
          eq: (c: string, v: string) => {
            gte: (c: string, v: string) => {
              order: (c: string, o: { ascending: boolean }) => { limit: (n: number) => Promise<{ data: Row[] | null }> }
            }
          }
        }
      }
    }
    const { data } = await db
      .from('events')
      .select('slug, title, starts_at, time_zone, is_cancelled')
      .eq('host_space_id', spaceId)
      .gte('starts_at', new Date().toISOString())
      .order('starts_at', { ascending: true })
      .limit(5)
    const str = (r: Row, k: string) => (typeof r[k] === 'string' ? (r[k] as string) : null)
    events = (data ?? [])
      .filter((r) => r.is_cancelled !== true && str(r, 'slug') && str(r, 'title'))
      .slice(0, 3)
      .map((r) => ({
        title: str(r, 'title') as string,
        when: formatEventWhen(str(r, 'starts_at'), str(r, 'time_zone')) || null,
        url: `${SITE_URL}/events/${str(r, 'slug')}`,
      }))
  } catch {
    events = []
  }

  const { veraEmailFromAsk } = await import('@/lib/ai/email-ask')
  const draft = await veraEmailFromAsk(
    { spaceName: space.brandName ?? space.name, about: space.about ?? space.tagline ?? null, ask, events },
    { profileId, spaceId },
  )
  if (!draft) return fail('Vera could not write this one. Try saying it another way, or start from a blank email.')
  const created = await createSpaceCampaign(spaceId, { subject: draft.subject, body: draft.body, topic: DEFAULT_EMAIL_TOPIC })
  if ('error' in created) return created
  return ok({ id: created.data.id })
}
