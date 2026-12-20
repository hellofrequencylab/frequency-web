import 'server-only'
import { randomUUID } from 'node:crypto'
import { openCalendarSecret, sealCalendarSecret } from './seal'
import { exportUrl, pullCalendar, type Busy, type Provider } from './practitioner-feed'

type Row = {
  id: string; profile_id: string; space_id: string; provider: Provider; zone: string; sealed: string
}
type Output = { error: unknown; data: Row[] | null }
type Query = PromiseLike<Output> & {
  select(keys: string): Query
  delete(): Query
  update(values: Record<string, unknown>): Query
  upsert(values: Record<string, unknown>, opts: { onConflict: string }): Query
  order(key: string, opts: { ascending: boolean }): Query
  limit(n: number): Query
  eq(k: string, v: string): Query
}
function feeds(db: unknown) {
  return (db as { from: (name: string) => Query }).from('practitioner_calendar_feeds')
}
function binding(row: Omit<Row,'sealed'>) {
  return { spaceId: row.space_id, connectionId: row.profile_id + '/' + row.id, provider: row.provider }
}
function snapshot(busy: Busy[]) {
  const now = new Date().toISOString()
  return { busy: '{' + busy.map(r => '[' + r.a + ',' + r.b + ')').join(',') + '}',
    failed: false, checked_at: now, attempted_at: now }
}

// A signed-in practitioner can change only their own source. No address is
// returned to the page or included in a log or error message.
export async function editPersonalFeed(db: unknown, space: string, person: string, zone: string,
  provider: Provider, address: string | null) {
  if (!address) {
    const result = await feeds(db).delete().eq('space_id',space).eq('profile_id',person).eq('provider',provider)
    return !result.error
  }
  try {
    const row = { id: randomUUID(), space_id: space, profile_id: person, zone, provider }
    const url = exportUrl(provider,address)
    const sealed = sealCalendarSecret(binding(row),'tokens', { url })
    if (!sealed) return false
    const data = await pullCalendar(provider,url,zone)
    const result = await feeds(db).upsert({ ...row, sealed, ...snapshot(data) }, { onConflict:'space_id,profile_id,provider' })
    return !result.error
  } catch { return false }
}

export async function refreshPersonalFeeds(db: unknown, exhausted?: () => boolean, limit=50) {
  const rows = await feeds(db).select('id,profile_id,space_id,zone,provider,sealed')
    .order('attempted_at',{ ascending: true }).limit(Math.min(200,limit))
  if (rows.error || !rows.data) return
  for (const row of rows.data) {
    if (exhausted?.()) break
    try {
      const source = openCalendarSecret(binding(row),'tokens',row.sealed) as { url?: string } | null
      if (!source?.url) throw Error('Calendar unavailable')
      const data = await pullCalendar(row.provider,source.url,row.zone)
      const saved = await feeds(db).update(snapshot(data)).eq('id',row.id)
      if (saved.error) throw Error('Calendar unavailable')
    } catch {
      await feeds(db).update({ failed:true,attempted_at:new Date().toISOString() }).eq('id',row.id)
    }
  }
}
