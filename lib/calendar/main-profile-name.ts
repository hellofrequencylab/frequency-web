// WHICH NAME A CALENDAR RECORD PRINTS FOR A PERSON (2026-11-29, owner screenshot: a to-do's Details read
// "Awesome Possum · Nov 5", a second profile of the Space owner, where his own name belonged).
//
// The schema's only link between two profiles of one person is the sign-in they share:
// `profiles.auth_user_id` carries an index and no unique constraint, so one auth user can own more than
// one profile row. There is no primary / secondary column. The platform's existing rule for "which of
// them is theirs" is the EARLIEST row (created_at ascending, nulls last, id breaking a tie): the one the
// signup trigger minted (supabase/migrations/20270345003300_event_rsvp_leads.sql says why). This module
// applies that rule to names. Pure; the read lives in lib/calendar/plan-comments-store.ts.

export interface ProfileNameRow {
  id: string
  display_name: string | null
  auth_user_id: string | null
  created_at: string | null
}

function earlier(a: ProfileNameRow, b: ProfileNameRow): ProfileNameRow {
  if (a.created_at !== b.created_at) {
    if (a.created_at === null) return b
    if (b.created_at === null) return a
    return a.created_at < b.created_at ? a : b
  }
  return a.id < b.id ? a : b
}

/** The name to print for each asked profile id: the display name of the earliest profile that shares
 *  its sign-in, else its own. A profile with no name anywhere is left out, so the caller's fallback
 *  (the Space's name, or "Someone") still shows. */
export function mainProfileNames(asked: readonly string[], rows: readonly ProfileNameRow[]): Map<string, string> {
  const byId = new Map(rows.map((r) => [r.id, r]))
  const mainByAuth = new Map<string, ProfileNameRow>()
  for (const r of rows) {
    if (!r.auth_user_id) continue
    const seen = mainByAuth.get(r.auth_user_id)
    mainByAuth.set(r.auth_user_id, seen ? earlier(seen, r) : r)
  }
  const out = new Map<string, string>()
  for (const id of asked) {
    const own = byId.get(id)
    if (!own) continue
    const main = own.auth_user_id ? mainByAuth.get(own.auth_user_id) : undefined
    const name = main?.display_name || own.display_name
    if (name) out.set(id, name)
  }
  return out
}
