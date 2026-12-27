import 'server-only'
// MOMENTS (EMAIL-158, plan 3.2, screen S1): the read behind "Good moments to write" on Email Home. Events
// are read as the caller (RLS applies) and only the ones this Space hosts; going counts come from the shared
// fail-safe counter. Nothing here writes or sends. The page that renders it is gated on managing the Space.
import { envFlag } from '@/lib/env/string'
import { goingCountsByEvent } from '@/lib/events/going-counts'
import { buildEventMoments, readNotNow, MOMENT_WINDOW_DAYS, type EmailMoment, type MomentEvent } from './email-moments-core'

type Row = Record<string, unknown>

export async function loadEmailMoments(spaceId: string, preferences: unknown, nowMs: number = Date.now()): Promise<EmailMoment[] | null> {
  if (!envFlag('EMAIL_MOMENTS_ENABLED')) return null
  let events: MomentEvent[] = []
  try {
    const { createClient } = await import('@/lib/supabase/server')
    const db = (await createClient()) as unknown as {
      from: (t: 'events') => {
        select: (c: string) => {
          eq: (c: string, v: string) => {
            gte: (c: string, v: string) => {
              lte: (c: string, v: string) => {
                order: (c: string, o: { ascending: boolean }) => { limit: (n: number) => Promise<{ data: Row[] | null }> }
              }
            }
          }
        }
      }
    }
    const { data } = await db
      .from('events')
      .select('id, title, starts_at, capacity, is_cancelled')
      .eq('host_space_id', spaceId)
      .gte('starts_at', new Date(nowMs).toISOString())
      .lte('starts_at', new Date(nowMs + MOMENT_WINDOW_DAYS * 86_400_000).toISOString())
      .order('starts_at', { ascending: true })
      .limit(10)
    events = (data ?? [])
      .filter((r) => typeof r.id === 'string' && typeof r.title === 'string' && typeof r.starts_at === 'string')
      .map((r) => ({
        id: r.id as string,
        title: r.title as string,
        startsAt: r.starts_at as string,
        capacity: typeof r.capacity === 'number' ? r.capacity : null,
        cancelled: r.is_cancelled === true,
      }))
  } catch {
    return []
  }
  if (events.length === 0) return []
  const going = await goingCountsByEvent(events.map((e) => e.id))
  return buildEventMoments(events, going, readNotNow(preferences), nowMs)
}
