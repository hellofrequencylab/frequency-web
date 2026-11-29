// LIVE-2590: the server half of "Let this Space keep in touch?" on a Space's free Journey or Practice.
//
// The join or adopt action calls one of these AFTER its own write landed, and only when the person
// ticked the box. Neither trusts the page for anything but the tick: the Space, the title, and whether
// the person is really in the program are all re-read here, so a hand-made POST cannot make someone a
// contact of a Space whose program they never started. Fail-safe: the join or adopt never fails
// because of this, and a miss simply means no contact.

import { createAdminClient } from '@/lib/supabase/admin'
import { keepInTouchAsk, keepInTouchFromProgram } from '@/lib/crm/lead-capture'
import { getJourneySaleState } from '@/lib/journeys/paid'

type Row = Record<string, unknown> | null
type Loose = {
  from: (t: string) => {
    select: (c: string) => {
      eq: (c: string, v: unknown) => {
        eq: (c: string, v: unknown) => { limit: (n: number) => PromiseLike<{ data: Row[] | null }> }
        maybeSingle: () => PromiseLike<{ data: Row }>
      }
    }
  }
}
const db = () => createAdminClient() as unknown as Loose
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null)

/** After a FREE Journey join: the person said yes to its Space keeping in touch. */
export async function keepInTouchAfterJourney(planId: string, profileId: string, pagePath: string | null): Promise<void> {
  try {
    const { data: plan } = await db().from('journey_plans').select('space_id, title, author_id').eq('id', planId).maybeSingle()
    const spaceId = str(plan?.space_id)
    if (!plan || !spaceId || plan.author_id === profileId) return
    // Paid programs never ask: a Journey sold in any form is not a free program.
    if ((await getJourneySaleState(planId)) !== 'free') return
    const { data: enrolled } = await db()
      .from('journey_enrollments')
      .select('id')
      .eq('plan_id', planId)
      .eq('profile_id', profileId)
      .limit(1)
    if (!enrolled || enrolled.length === 0) return
    await keepInTouchFromProgram({ spaceId, profileId, program: 'journey', label: str(plan.title), pagePath })
  } catch {
    /* fail-safe: the join already landed */
  }
}

/** After a Practice adopt: the person said yes to the practice's Space keeping in touch. */
export async function keepInTouchAfterPractice(practiceId: string, profileId: string, pagePath: string | null): Promise<void> {
  try {
    const { data: practice } = await db().from('practices').select('space_id, title, created_by').eq('id', practiceId).maybeSingle()
    const spaceId = str(practice?.space_id)
    if (!practice || !spaceId || practice.created_by === profileId) return
    const { data: held } = await db()
      .from('member_practices')
      .select('active')
      .eq('practice_id', practiceId)
      .eq('profile_id', profileId)
      .limit(1)
    if (!held || held[0]?.active !== true) return
    await keepInTouchFromProgram({ spaceId, profileId, program: 'practice', label: str(practice.title), pagePath })
  } catch {
    /* fail-safe: the adopt already landed */
  }
}

/** The Space name to ask about on a Practice page, or null when the page should not ask: no Space
 *  behind the practice, the viewer made it, or they already answered that Space (keepInTouchAsk). */
export async function practiceKeepInTouchAsk(practiceId: string, profileId: string | null): Promise<string | null> {
  if (!profileId) return null
  try {
    const { data: practice } = await db().from('practices').select('space_id, created_by').eq('id', practiceId).maybeSingle()
    const spaceId = str(practice?.space_id)
    if (!practice || !spaceId || practice.created_by === profileId) return null
    return await keepInTouchAsk(spaceId, profileId)
  } catch {
    return null
  }
}

/** The same ask for a whole grid of Practices (the library's Adopt buttons), in one read of the
 *  practices and one keepInTouchAsk per distinct Space, so 24 cards never cost 24 lookups. Returns
 *  practice id to Space name for the cards that should ask; a card missing from the map asks nothing. */
export async function practicesKeepInTouchAsk(practiceIds: string[], profileId: string | null): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const ids = [...new Set(practiceIds.filter(Boolean))]
  if (!profileId || ids.length === 0) return out
  try {
    const { data } = (await (createAdminClient() as unknown as {
      from: (t: string) => { select: (c: string) => { in: (c: string, v: string[]) => PromiseLike<{ data: Row[] | null }> } }
    })
      .from('practices')
      .select('id, space_id, created_by')
      .in('id', ids)) as { data: Row[] | null }
    const asking = (data ?? []).filter((p) => str(p?.space_id) && p?.created_by !== profileId)
    const spaces = [...new Set(asking.map((p) => str(p?.space_id) as string))]
    const names = new Map(await Promise.all(spaces.map(async (s) => [s, await keepInTouchAsk(s, profileId)] as const)))
    for (const p of asking) {
      const name = names.get(str(p?.space_id) as string)
      const id = str(p?.id)
      if (name && id) out.set(id, name)
    }
  } catch {
    /* fail-safe: no card asks */
  }
  return out
}
