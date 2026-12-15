// WHO IS ON THE TEAM TODAY (LIVE-3746): the people a decision can be signed by and a vendor's access can be
// given to. Site Admins and Janitors (profiles.web_role) plus everyone with a Team row (team_members). The
// decision log and the vendor register both read it, and the vendor register also uses it to notice a
// person who still has access to a service after they left the Team.
//
// It takes the caller's database handle and imports none of its own, so it adds no service-role importer.
// lib/team is not read or changed: this is two small reads of the tables it sits on.

type Row = Record<string, unknown>
type Res = { data: Row[] | null; error: { message?: string } | null }
interface PeopleQuery extends PromiseLike<Res> {
  select: (cols: string) => PeopleQuery
  in: (k: string, v: readonly string[]) => PeopleQuery
  limit: (n: number) => PeopleQuery
}
interface PeopleDb {
  from: (table: string) => unknown
}

export interface OpsPerson {
  id: string
  name: string
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null)
const nameOf = (p: Row): string => str(p.display_name) ?? (str(p.handle) ? `@${p.handle}` : 'A teammate')

async function rows(q: PeopleQuery): Promise<Row[]> {
  const { data, error } = await q
  if (error) throw new Error(error.message ?? 'read failed')
  return data ?? []
}

/** The Team today, by name. THROWS when it cannot be read, so a caller never mistakes "could not read"
 *  for "nobody is on the Team" (which would mark every person as having left). */
export async function readOpsPeople(db: PeopleDb): Promise<OpsPerson[]> {
  const from = (table: string) => db.from(table) as PeopleQuery
  const [byRole, team] = await Promise.all([
    rows(from('profiles').select('id, display_name, handle').in('web_role', ['admin', 'janitor']).limit(200)),
    rows(from('team_members').select('profile_id').limit(200)),
  ])
  const extra = team.map((t) => str(t.profile_id)).filter((id): id is string => !!id && !byRole.some((p) => p.id === id))
  const more = extra.length ? await rows(from('profiles').select('id, display_name, handle').in('id', extra).limit(200)) : []
  const people = new Map<string, string>()
  for (const p of [...byRole, ...more]) {
    const id = str(p.id)
    if (id) people.set(id, nameOf(p))
  }
  return [...people].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
}

/** Display names for profile ids that are no longer on the Team (a past signer, a person who left). */
export async function readNames(db: PeopleDb, ids: readonly string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {}
  const found = await rows((db.from('profiles') as PeopleQuery).select('id, display_name, handle').in('id', ids).limit(200))
  return Object.fromEntries(found.map((p) => [String(p.id), nameOf(p)]))
}
