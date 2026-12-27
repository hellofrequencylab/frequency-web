'use server'

// TELL YOUR PEOPLE, VERA'S DRAFT (EMAIL-149, screen S3d; ADR-2043). The one client-callable action the sheet
// uses to ask Vera for its first note. It writes nothing and sends nothing: it returns words for the host to
// read. Gated on the switch, on the caller being able to edit this Space, and on the event or product being
// this Space's own; the facts are re-read on the server, never taken from the browser.

import { withVisibleLocation } from '@/lib/events/visible-location'
import { getMyProfileId } from '@/lib/auth'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { envFlag } from '@/lib/env/string'
import { SITE_URL } from '@/lib/site'
import { getSpaceById } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { formatEventWhen } from '@/lib/time/zone'

export async function writeTellPeopleNote(
  spaceId: string,
  kind: 'event' | 'product',
  itemId: string,
): Promise<ActionResult<{ subject: string; body: string }>> {
  if (!envFlag('EMAIL_VERA_COMPOSE_ENABLED')) return fail('Vera is not writing these yet.')
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in first.')
  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')
  const caps = await getSpaceCapabilities(space, profileId)
  if (!caps.canEditProfile) return fail('You cannot write for this space.')
  const spaceName = space.brandName ?? space.name

  let facts: import('@/lib/ai/tell-people-note-core').TellNoteFacts | null = null
  if (kind === 'event') {
    const { createClient } = await import('@/lib/supabase/server')
    const db = (await createClient()) as unknown as {
      from: (t: 'events') => {
        select: (c: string) => {
          eq: (c: string, v: string) => { maybeSingle: () => Promise<{ data: Record<string, unknown> | null }> }
        }
      }
    }
    const { data: e } = await db
      .from('events')
      .select('id, slug, title, description, starts_at, time_zone, venue_name, location, hide_address, city, region, host_space_id, attendance_mode')
      .eq('id', itemId)
      .maybeSingle()
    if (!e || e.host_space_id !== spaceId) return fail('That event is not this space’s.')
    const str = (k: string) => (typeof e[k] === 'string' ? (e[k] as string) : null)
    // The note goes to the whole list, so a hidden address gives way to the city (LIVE-4750).
    const hidden = e.hide_address === true
    const where = withVisibleLocation({ hide_address: hidden, location: str('location'), city: str('city'), region: str('region') }).location ?? null
    facts = {
      kind: 'event',
      spaceName,
      title: str('title') ?? '',
      when: formatEventWhen(str('starts_at'), str('time_zone')) || null,
      place: str('attendance_mode') === 'online' ? 'online' : hidden ? where : (str('venue_name') ?? where),
      about: str('description'),
      url: `${SITE_URL}/events/${str('slug')}`,
    }
  } else {
    const [{ getProduct }, { formatPriceCents }] = await Promise.all([
      import('@/lib/commerce/products'),
      import('@/lib/commerce/types'),
    ])
    const p = await getProduct(itemId)
    if (!p || p.ownerKind !== 'space' || p.ownerSpaceId !== spaceId) return fail('That item is not this space’s.')
    facts = {
      kind: 'product',
      spaceName,
      title: p.title,
      when: p.priceCents > 0 ? formatPriceCents(p.priceCents) : null,
      place: null,
      about: p.description,
      url: `${SITE_URL}/market/${p.id}`,
    }
  }

  const { veraTellPeopleNote } = await import('@/lib/ai/tell-people-note')
  const note = await veraTellPeopleNote(facts, { profileId, spaceId })
  return note ? ok(note) : fail('Vera could not write this one. The plain note is ready.')
}
