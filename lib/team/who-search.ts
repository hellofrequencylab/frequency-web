// THE "WHO" SEARCH ON /admin/team "Add someone" (owner 2026-12-16: "Why isn't this auto searching users?").
// Pure half: clean the typed text, and turn profile and contact rows into one short ranked list. The read
// half is searchTeamPeople in ./team. Client-safe (no server imports): the picker imports the types.

/** One row in the Who list. `value` is what the form posts: an @handle, or an email for someone with no account. */
export type TeamWhoOption = {
  value: string
  name: string
  /** The second line: @handle and email, or "No account yet". */
  hint: string
  avatarUrl: string | null
  onTeam: boolean
}

export const WHO_MIN_CHARS = 2
export const WHO_MAX_SHOWN = 8

/** The typed text as a search term: no leading @, no PostgREST grammar, lower case, capped. Null when too short. */
export function whoTerm(raw: string): string | null {
  const t = raw
    .trim()
    .replace(/^@+/, '')
    .replace(/[(),%_\\*"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .slice(0, 80)
  return t.length >= WHO_MIN_CHARS ? t : null
}

export type WhoProfileRow = { id: string; handle: string | null; name: string | null; avatarUrl: string | null; email: string | null }
export type WhoContactRow = { email: string; name: string | null }

/** Rank: exact handle, then handle or name starting with the term, then email starting with it, then the rest. */
function rank(term: string, handle: string, name: string, email: string): number {
  if (handle === term) return 0
  if (handle.startsWith(term)) return 1
  if (name.startsWith(term) || name.split(' ').some((w) => w.startsWith(term))) return 2
  if (email.startsWith(term)) return 3
  return 4
}

export function mergeWhoHits(input: {
  term: string
  profiles: readonly WhoProfileRow[]
  /** Contacts with no account (they can still join the Team as a CRM contact). */
  pending: readonly WhoContactRow[]
  teamIds: ReadonlySet<string>
}): TeamWhoOption[] {
  const term = input.term.toLowerCase()
  const seen = new Set<string>()
  const scored: Array<{ score: number; option: TeamWhoOption }> = []
  for (const p of input.profiles) {
    if (!p.handle || seen.has(p.id)) continue
    seen.add(p.id)
    const handle = p.handle.toLowerCase()
    const name = (p.name ?? '').trim()
    const email = (p.email ?? '').toLowerCase()
    if (email) seen.add(`e:${email}`)
    scored.push({
      score: rank(term, handle, name.toLowerCase(), email),
      option: {
        value: `@${p.handle}`,
        name: name || `@${p.handle}`,
        hint: [`@${p.handle}`, p.email].filter(Boolean).join(' · '),
        avatarUrl: p.avatarUrl,
        onTeam: input.teamIds.has(p.id),
      },
    })
  }
  for (const c of input.pending) {
    const email = c.email.trim().toLowerCase()
    if (!email || seen.has(`e:${email}`)) continue
    seen.add(`e:${email}`)
    const name = (c.name ?? '').trim()
    scored.push({
      score: rank(term, '', name.toLowerCase(), email) + 0.5,
      option: { value: email, name: name || email, hint: name ? `${email} · No account yet` : 'No account yet', avatarUrl: null, onTeam: false },
    })
  }
  return scored
    .sort((a, b) => a.score - b.score || a.option.name.localeCompare(b.option.name))
    .slice(0, WHO_MAX_SHOWN)
    .map((s) => s.option)
}
