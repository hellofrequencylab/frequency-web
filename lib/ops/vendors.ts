// THE VENDOR AND ACCESS REGISTER, THE READS AND THE WRITES (LIVE-3746), for /admin/vendors.
//
//   Vendors          ops_vendors, one row per outside service. Read whole (the register is small).
//   The Team today   lib/ops/people.ts: who can be an owner or be given access, and who has since left.
//                    When the Team cannot be read, nobody is said to have left.
//
// THE TABLE MAY NOT EXIST YET: the page ships before its migration is applied, so a missing table is
// `storage: 'off'` (the usual list still shows, as a reference; saving does not), never a crash. A table
// that is there but cannot be read is `storage: 'error'`. In both cases the summary's numbers are null.
//
// NO SECRET IS READ OR WRITTEN HERE. The register holds how people sign in, never a password, token or
// key; the form schema in vendors-core.ts refuses text that looks like one before any write is called.
//
// A vendor is archived, never deleted, so its history stays. Server-only, service-role (the table is
// service-role only). The page and every action gate on Site Admin and up before calling.

import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { monthClock } from './budget-core'
import { readNames, readOpsPeople, type OpsPerson } from './people'
import { USUAL_VENDORS, VENDORS_HREF, buildVendors, toVendor, vendorColumns, type Vendor, type VendorInput } from './vendors-core'

type Row = Record<string, unknown>
type Res = { data: Row[] | null; error: { message?: string; code?: string } | null }
interface Query extends PromiseLike<Res> {
  select: (cols: string) => Query
  insert: (rows: Row[]) => Query
  update: (row: Row) => Query
  eq: (k: string, v: unknown) => Query
  order: (k: string, o: { ascending: boolean }) => Query
  limit: (n: number) => Query
}
type Db = { from: (table: string) => Query }

const TABLE = 'ops_vendors'
const COLS = 'id, name, purpose, category, owner_profile_id, access, login_method, monthly_cost_cents, billing_day, renews_on, plan, account_ref, status, notes, dashboard_url, last_reviewed_on, archived_at'
const MAX_ROWS = 500

async function rows(q: Query): Promise<Row[]> {
  const { data, error } = await q
  if (error) throw Object.assign(new Error(error.message ?? 'read failed'), { code: error.code })
  return data ?? []
}

/** Postgres and the API's own codes for "this table does not exist". */
const isMissingTable = (err: unknown): boolean => {
  const code = (err as { code?: string } | null)?.code
  const message = err instanceof Error ? err.message : ''
  return code === '42P01' || code === 'PGRST205' || /could not find the table|relation .* does not exist/i.test(message)
}

/** on: the register can be read and written. off: the table is not there yet. error: it could not be read. */
type VendorsStorage = 'on' | 'off' | 'error'

async function readVendors(): Promise<{ storage: VendorsStorage; vendors: Vendor[]; db: Db | null }> {
  try {
    const db = createAdminClient() as unknown as Db
    const found = await rows(db.from(TABLE).select(COLS).order('name', { ascending: true }).limit(MAX_ROWS))
    return { storage: 'on', vendors: found.map(toVendor).filter((v): v is Vendor => v !== null), db }
  } catch (err) {
    if (isMissingTable(err)) return { storage: 'off', vendors: [], db: null }
    console.error('[vendors] the register could not be read:', err instanceof Error ? err.message : err)
    return { storage: 'error', vendors: [], db: null }
  }
}

async function soft<T>(what: string, run: () => Promise<T>): Promise<T | null> {
  try {
    return await run()
  } catch (err) {
    console.error(`[vendors] ${what} unreadable:`, err instanceof Error ? err.message : err)
    return null
  }
}

interface VendorsView extends ReturnType<typeof buildVendors> {
  generatedAt: string
  /** Today, YYYY-MM-DD, home time zone. */
  today: string
  storage: VendorsStorage
  /** The Team today: who can own a service or be given access. Empty when it could not be read. */
  people: OpsPerson[]
  /** Display names by profile id, for everyone named on a vendor, people who left included. */
  names: Record<string, string>
  href: typeof VENDORS_HREF
}

/** Everything /admin/vendors shows. Server-only; the caller has gated on staff. Never throws. */
export async function loadVendors(now: Date = new Date()): Promise<VendorsView> {
  const today = monthClock(now).today
  const stored = await readVendors()
  let db: Db | null = stored.db
  try {
    db ??= createAdminClient() as unknown as Db
  } catch {
    db = null
  }
  const handle = db
  const team = handle ? await soft('the Team', () => readOpsPeople(handle)) : null
  const board = buildVendors(stored.vendors, today, team ? new Set(team.map((p) => p.id)) : null)

  const names: Record<string, string> = Object.fromEntries((team ?? []).map((p) => [p.id, p.name]))
  const others = [...new Set(stored.vendors.flatMap((v) => [v.ownerId, ...v.access.map((a) => a.profileId)]).filter((id): id is string => !!id && !names[id]))]
  if (handle && others.length) Object.assign(names, (await soft('names', () => readNames(handle, others))) ?? {})

  return { ...board, generatedAt: now.toISOString(), today, storage: stored.storage, people: team ?? [], names, href: VENDORS_HREF }
}

interface VendorsSummary {
  /** Services in use: active, on trial or being cancelled. */
  active: number | null
  /** Renewal dates in the next 30 days. */
  renewals30d: number | null
  /** Services fewer than two people can get into. */
  singleAccess: number | null
  /** Never reviewed, or not in the last 90 days. */
  staleReview: number | null
  /** What the services in use cost a month, where a cost is entered. Null when none is. */
  monthlyCostCents: number | null
  available: boolean
  href: typeof VENDORS_HREF
}

/** The numbers a dashboard card needs, and where the full page is. Never throws, never a made-up zero:
 *  before the table exists, or when it cannot be read, every number is null. */
export async function loadVendorsSummary(now: Date = new Date()): Promise<VendorsSummary> {
  const none: VendorsSummary = { active: null, renewals30d: null, singleAccess: null, staleReview: null, monthlyCostCents: null, available: false, href: VENDORS_HREF }
  try {
    const stored = await readVendors()
    if (stored.storage !== 'on') return none
    const { active, renewals30d, singleAccess, staleReview, monthlyCostCents } = buildVendors(stored.vendors, monthClock(now).today, null)
    return { active, renewals30d, singleAccess, staleReview, monthlyCostCents, available: true, href: VENDORS_HREF }
  } catch (err) {
    console.error('[vendors] summary failed:', err instanceof Error ? err.message : err)
    return none
  }
}

// ── The writes ──────────────────────────────────────────────────────────────────────────────────
// Each is called only by a gated server action that has parsed its input with the schemas in
// vendors-core.ts and writes the audit line. Each returns what changed, for that line.

type VendorWrite<T> = { ok: true; changed: T } | { ok: false; reason: 'off' | 'failed' | 'gone' | 'taken' }

const failed = (what: string, err: unknown): { ok: false; reason: 'off' | 'failed' | 'taken' } => {
  if (isMissingTable(err)) return { ok: false, reason: 'off' }
  // The unique index on the live name: this service is already in the register.
  if ((err as { code?: string } | null)?.code === '23505') return { ok: false, reason: 'taken' }
  console.error(`[vendors] ${what} failed:`, err instanceof Error ? err.message : err)
  return { ok: false, reason: 'failed' }
}

/** Add a vendor (no id) or change one. */
export async function saveVendor(input: VendorInput, actorId: string, now: Date = new Date()): Promise<VendorWrite<{ id: string; before: Row | null; after: Row }>> {
  try {
    const db = createAdminClient() as unknown as Db
    const after = vendorColumns(input)
    if (!input.id) {
      const [made] = await rows(db.from(TABLE).insert([{ ...after, created_by: actorId, updated_by: actorId }]).select('id'))
      if (!made?.id) throw new Error('the vendor was not written')
      return { ok: true, changed: { id: String(made.id), before: null, after } }
    }
    const [before] = await rows(db.from(TABLE).select(COLS).eq('id', input.id).limit(1))
    if (!before) return { ok: false, reason: 'gone' }
    await rows(db.from(TABLE).update({ ...after, updated_by: actorId, updated_at: now.toISOString() }).eq('id', input.id).select('id'))
    return { ok: true, changed: { id: input.id, before, after } }
  } catch (err) {
    return failed('saving a vendor', err)
  }
}

/** Archive a vendor, or bring an archived one back. Nothing is deleted. */
export async function setVendorArchived(id: string, archived: boolean, actorId: string, now: Date = new Date()): Promise<VendorWrite<{ id: string; name: string; archived: boolean }>> {
  try {
    const db = createAdminClient() as unknown as Db
    const stamp = now.toISOString()
    const [row] = await rows(
      db.from(TABLE).update({ archived_at: archived ? stamp : null, archived_by: archived ? actorId : null, updated_by: actorId, updated_at: stamp }).eq('id', id).select('id, name'),
    )
    if (!row) return { ok: false, reason: 'gone' }
    return { ok: true, changed: { id, name: String(row.name), archived } }
  } catch (err) {
    return failed(archived ? 'archiving a vendor' : 'restoring a vendor', err)
  }
}

/** Say a vendor was looked over today: who has access, what it costs, whether it is still needed. */
export async function markVendorReviewed(id: string, actorId: string, now: Date = new Date()): Promise<VendorWrite<{ id: string; name: string; reviewedOn: string }>> {
  try {
    const db = createAdminClient() as unknown as Db
    const reviewedOn = monthClock(now).today
    const [row] = await rows(db.from(TABLE).update({ last_reviewed_on: reviewedOn, updated_by: actorId, updated_at: now.toISOString() }).eq('id', id).select('id, name'))
    if (!row) return { ok: false, reason: 'gone' }
    return { ok: true, changed: { id, name: String(row.name), reviewedOn } }
  } catch (err) {
    return failed('marking a vendor reviewed', err)
  }
}

/** Add the picked rows of the usual list. A name already in the register is skipped, so picking the list
 *  twice adds nothing twice. Each is added with only its name, purpose and category: the owner, the
 *  access list and the cost are for a person to fill in. */
export async function addUsualVendors(picked: readonly string[], actorId: string): Promise<VendorWrite<{ added: string[]; skipped: string[] }>> {
  try {
    const db = createAdminClient() as unknown as Db
    const live = new Set((await rows(db.from(TABLE).select('name, archived_at').limit(MAX_ROWS))).filter((r) => !r.archived_at).map((r) => String(r.name).trim().toLowerCase()))
    const wanted = USUAL_VENDORS.filter((u) => picked.includes(u.name))
    const fresh = wanted.filter((u) => !live.has(u.name.toLowerCase()))
    if (fresh.length) {
      await rows(db.from(TABLE).insert(fresh.map((u) => ({ name: u.name, purpose: u.purpose, category: u.category, status: 'active', created_by: actorId, updated_by: actorId }))).select('id'))
    }
    return { ok: true, changed: { added: fresh.map((u) => u.name), skipped: wanted.filter((u) => !fresh.includes(u)).map((u) => u.name) } }
  } catch (err) {
    return failed('adding the usual vendors', err)
  }
}
