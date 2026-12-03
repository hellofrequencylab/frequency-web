// AUDIENCE IN PLAIN WORDS (owner 2026-12-03: the Marketing list showed "profiles:0552b215-..."). A campaign's
// `segment` is a machine key: a builtin audience, a saved segment, an event's RSVPs, or a hand-picked set of people
// (`profile:<id>`, `profiles:<id,...>`, `contact:<id>`, `contacts:<id,...>`). This turns any of them into words. PURE:
// the caller resolves the people's names and passes them in.

const BUILTIN_WORDS: Record<string, string> = {
  members: 'All members',
  members_not_founders: 'Members without a Founder seat',
  subscribed_members: 'Subscribed members',
  all_contacts: 'Everyone on the contact list',
  imported_contacts: "Daniel's personal list",
  site_signups: 'Site sign-ups',
  quiet_14: 'Members quiet for 14 days',
  quiet_30: 'Members quiet for 30 days',
  quiet_60: 'Members quiet for 60 days',
}

/** The ids a hand-picked audience names, with the kind of id, or null for any other audience. */
export function pickedAudienceIds(segment: string): { kind: 'profiles' | 'contacts'; ids: string[] } | null {
  const m = /^(profiles?|contacts?):(.*)$/.exec(segment.trim())
  if (!m) return null
  const ids = m[2].split(',').map((s) => s.trim()).filter(Boolean)
  return { kind: m[1].startsWith('profile') ? 'profiles' : 'contacts', ids }
}

const words = (s: string) => s.replace(/[_-]+/g, ' ').trim()

/**
 * `segment` in plain words. `names` maps a profile or contact id to that person's name (or email). `segmentNames`
 * maps a saved segment key to its label.
 */
export function audienceLabel(
  segment: string | null | undefined,
  names: ReadonlyMap<string, string> = new Map(),
  segmentNames: ReadonlyMap<string, string> = new Map(),
): string {
  const key = (segment ?? '').trim()
  if (!key) return 'No audience set'
  if (BUILTIN_WORDS[key]) return BUILTIN_WORDS[key]
  const saved = segmentNames.get(key)
  if (saved) return saved.replace(/^Segment:\s*/, '')
  const picked = pickedAudienceIds(key)
  if (picked) {
    const known = picked.ids.map((id) => names.get(id)).filter((n): n is string => !!n)
    if (picked.ids.length === 1) return known[0] ?? '1 person'
    if (known.length > 0 && known.length === picked.ids.length && known.length <= 3) return known.join(', ')
    return `${picked.ids.length} people`
  }
  if (key.startsWith('event:')) return 'People going to an event'
  if (key.startsWith('seg:')) return `Segment: ${words(key.slice('seg:'.length))}`
  return words(key).replace(/^./, (c) => c.toUpperCase())
}
