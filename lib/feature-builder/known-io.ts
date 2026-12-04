import 'server-only'

// THE BUILDER CARRY (LIVE-3122), the IO half: what a signed-in member already told us, read under their own session
// from their profile (the personal Spotlight lives there: name, line, link) and their newest Space. Every builder page
// turns it into its starting answers with seedFor (./carry). A failed read carries nothing; the builder still works.

import { createClient } from '@/lib/supabase/server'
import type { KnownFacts } from './carry'

export async function loadKnownFacts(profileId: string): Promise<KnownFacts> {
  try {
    const db = await createClient()
    const [{ data: p }, { data: s }, { data: u }] = await Promise.all([
      db.from('profiles').select('display_name, handle, bio, website, phone, city, meta').eq('id', profileId).maybeSingle(),
      db.from('spaces').select('name, tagline, about').eq('owner_profile_id', profileId).eq('status', 'active').order('created_at', { ascending: false }).limit(1).maybeSingle(),
      db.auth.getUser(),
    ])
    const meta = (p?.meta ?? {}) as { beta?: { location?: { label?: unknown } } }
    const label = typeof meta.beta?.location?.label === 'string' ? meta.beta.location.label.split(',')[0] : undefined
    const opt = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
    return {
      name: opt(p?.display_name),
      line: opt(p?.bio),
      link: opt(p?.website),
      handle: opt(p?.handle),
      place: opt(p?.city) ?? opt(label),
      phone: opt(p?.phone),
      email: opt(u?.user?.email),
      spaceName: opt(s?.name),
      spaceLine: opt(s?.tagline),
      spaceAbout: opt(s?.about),
    }
  } catch {
    return {}
  }
}
