// THE PERSON HOSTING AN EVENT, AS THE EVENT JSON-LD MAY NAME THEM (SCAN-1563).
//
// eventSchema (lib/jsonld.ts) named a Circle or a Space as organizer and nobody else, so an event a
// person hosts alone published no organizer and no event published a performer. This resolves the
// host profile (events.host_id) to a display name, plus the handle ONLY when that person's
// organizer page (/discover/events/organizer/<handle>) is listed: the same rule the sitemap uses
// (app/sitemap.ts reads public_organizer_handles, the hosts with an upcoming public event), read
// here through public_organizer_events for that one handle so nothing walks the whole list.
//
// Never named: the platform's own house account (lib/events/platform-credit.ts), a demo profile,
// or a profile with no display name. FAIL-SOFT: any failure is null (no Person), or a name with no
// url when only the organizer-page check failed.

import { createAdminClient } from '@/lib/supabase/admin'
import { createPublicClient } from '@/lib/supabase/public'
import { isPlatformAccount } from '@/lib/events/platform-credit'

export type EventHostPerson = { name: string; handle: string | null }

type OrganizerRow = { id: string | null; slug: string | null; is_past: boolean | null }

/** Does /discover/events/organizer/<handle> list at least one upcoming public event? */
export async function organizerPageListed(handle: string): Promise<boolean> {
  try {
    const { data, error } = await createPublicClient().rpc('public_organizer_events', { _handle: handle })
    if (error || !Array.isArray(data)) return false
    return (data as OrganizerRow[]).some((r) => !!r.id && !!r.slug && r.is_past === false)
  } catch {
    return false
  }
}

/** The Person node's inputs from a host profile the caller already holds. */
export async function hostPersonFromProfile(
  host: { display_name?: string | null; handle?: string | null; is_demo?: boolean | null } | null | undefined,
): Promise<EventHostPerson | null> {
  const name = typeof host?.display_name === 'string' ? host.display_name.trim() : ''
  const handle = typeof host?.handle === 'string' ? host.handle.trim() : ''
  if (!host || !name || host.is_demo || isPlatformAccount(handle)) return null
  return { name, handle: handle && (await organizerPageListed(handle)) ? handle : null }
}

/** The Person node's inputs from an event's host_id. Service-role read of a name and a handle. */
export async function getEventHostPerson(hostId: string | null | undefined): Promise<EventHostPerson | null> {
  if (!hostId) return null
  try {
    const db = createAdminClient() as unknown as {
      from: (table: string) => {
        select: (cols: string) => {
          eq: (col: string, val: string) => {
            maybeSingle: () => PromiseLike<{
              data: { display_name: string | null; handle: string | null; is_demo: boolean | null } | null
              error: unknown
            }>
          }
        }
      }
    }
    const { data, error } = await db.from('profiles').select('display_name, handle, is_demo').eq('id', hostId).maybeSingle()
    if (error || !data) return null
    return await hostPersonFromProfile(data)
  } catch {
    return null
  }
}
