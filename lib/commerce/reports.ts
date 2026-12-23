// Trust & Safety reports for the marketplace (ADR-39Y). One polymorphic table spans
// listings, commerce products, orders, and profiles (target_kind). Members file a
// report from a detail page; moderators triage from /admin/marketplace/reports.
// Server-only (admin client behind app-code authz).

import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'

function db(): SupabaseClient {
  return createAdminClient()
}

export type ReportTargetKind = 'listing' | 'product' | 'order' | 'profile'
export type ReportStatus = 'open' | 'reviewing' | 'actioned' | 'dismissed'

export interface MarketplaceReport {
  id: string
  reporterId: string | null
  targetKind: ReportTargetKind
  targetId: string
  reason: string
  detail: string | null
  status: ReportStatus
  createdAt: string
}

const COLS = 'id, reporter_id, target_kind, target_id, reason, detail, status, created_at'

function rowToReport(r: Record<string, unknown>): MarketplaceReport {
  return {
    id: r.id as string,
    reporterId: (r.reporter_id as string) ?? null,
    targetKind: r.target_kind as ReportTargetKind,
    targetId: r.target_id as string,
    reason: r.reason as string,
    detail: (r.detail as string) ?? null,
    status: r.status as ReportStatus,
    createdAt: r.created_at as string,
  }
}

export interface ReportedListing {
  title: string
  path: string
  status: string
  takenDown: boolean
}

/** The Classifieds or Housing listings behind a set of 'listing' reports, by id. One target kind covers
 *  both tables, and an id is only ever in one of them. Throws on a failed read. */
export async function reportedListings(ids: string[]): Promise<Map<string, ReportedListing>> {
  const out = new Map<string, ReportedListing>()
  const wanted = [...new Set(ids)]
  if (wanted.length === 0) return out
  const [homes, classifieds] = await Promise.all([
    db().from('listings').select('id, title, status, vertical, taken_down_at').in('id', wanted),
    db().from('market_listings').select('id, title, status, taken_down_at').in('id', wanted),
  ])
  if (homes.error || classifieds.error) {
    throw new Error(`reported listings read failed: ${(homes.error ?? classifieds.error)!.message}`)
  }
  type Row = { id: string; title: string; status: string; vertical?: string; taken_down_at: string | null }
  for (const r of (classifieds.data ?? []) as Row[]) {
    out.set(r.id, { title: r.title, path: `/classifieds/${r.id}`, status: r.status, takenDown: !!r.taken_down_at })
  }
  for (const r of (homes.data ?? []) as Row[]) {
    out.set(r.id, { title: r.title, path: `/housing/${r.id}`, status: r.status, takenDown: !!r.taken_down_at })
  }
  return out
}

export interface TakenDownListing {
  id: string
  title: string
  board: 'Classifieds' | 'Housing'
  takenDownAt: string
  /** What it goes back to: the status its lister left it in. */
  returnsTo: string
}

/** The listings staff have down now, latest first. Throws on a failed read. */
export async function takenDownListings(limit = 100): Promise<TakenDownListing[]> {
  const read = (table: 'listings' | 'market_listings') =>
    db().from(table).select('id, title, taken_down_at, taken_down_from').not('taken_down_at', 'is', null).order('taken_down_at', { ascending: false }).limit(limit)
  const [homes, classifieds] = await Promise.all([read('listings'), read('market_listings')])
  if (homes.error || classifieds.error) {
    throw new Error(`taken down listings read failed: ${(homes.error ?? classifieds.error)!.message}`)
  }
  type Row = { id: string; title: string; taken_down_at: string; taken_down_from: string | null }
  const rows = (data: unknown, board: TakenDownListing['board']) =>
    ((data ?? []) as Row[]).map((r) => ({ id: r.id, title: r.title, board, takenDownAt: r.taken_down_at, returnsTo: r.taken_down_from ?? 'closed' }))
  return [...rows(homes.data, 'Housing'), ...rows(classifieds.data, 'Classifieds')]
    .sort((a, b) => Date.parse(b.takenDownAt) - Date.parse(a.takenDownAt))
    .slice(0, limit)
}

export type PutBackOutcome = 'active' | 'claimed' | 'closed' | 'changed' | 'gone'

/** Undo the takedown made at `takenDownAt`, returning the listing to the status its lister left it in.
 *  'changed' when that takedown is no longer in place, 'gone' when the listing was deleted. */
export async function putBackListing(listingId: string, takenDownAt: string): Promise<PutBackOutcome> {
  const { data, error } = await db().rpc('marketplace_put_back_listing', { p_listing: listingId, p_taken_down_at: takenDownAt })
  if (error) throw new Error(`Could not put the listing back: ${error.message}`)
  return (data as PutBackOutcome | null) ?? 'gone'
}

const BOARDS = [
  { table: 'market_listings', owner: 'author_id', path: '/classifieds', referenceType: 'classified_listing' },
  { table: 'listings', owner: 'owner_profile_id', path: '/housing', referenceType: 'housing_listing' },
] as const

export interface ListerOfListing {
  listerId: string | null
  title: string
  path: string
  referenceType: (typeof BOARDS)[number]['referenceType']
}

/** Whose Classifieds or Housing listing this is, to tell them what happened to it. Throws on a failed read. */
export async function listerOfListing(listingId: string): Promise<ListerOfListing | null> {
  for (const board of BOARDS) {
    const { data, error } = await db().from(board.table).select(`title, ${board.owner}`).eq('id', listingId).maybeSingle()
    if (error) throw new Error(`listing read failed: ${error.message}`)
    if (!data) continue
    const row = data as unknown as Record<string, string | null>
    return { listerId: row[board.owner] ?? null, title: row.title?.trim() || 'your listing', path: `${board.path}/${listingId}`, referenceType: board.referenceType }
  }
  return null
}

/** Close a reported listing and settle every open report on it, in one transaction. False when
 *  the listing no longer exists. */
export async function takeDownReportedListing(listingId: string): Promise<boolean> {
  const { data, error } = await db().rpc('marketplace_take_down_listing', { p_listing: listingId })
  if (error) throw new Error(`Could not take the listing down: ${error.message}`)
  return data === 'housing' || data === 'classified'
}

/** File a report. Reporter must be the signed-in member (caller enforces). A member who already has a
 *  report waiting on the same thing is told it is filed; the queue keeps the one line. */
export async function createMarketplaceReport(input: {
  reporterId: string
  targetKind: ReportTargetKind
  targetId: string
  reason: string
  detail?: string | null
}): Promise<boolean> {
  const reason = input.reason.trim().slice(0, 200)
  if (!reason) return false
  const { data: waiting } = await db()
    .from('marketplace_reports')
    .select('id')
    .eq('reporter_id', input.reporterId)
    .eq('target_kind', input.targetKind)
    .eq('target_id', input.targetId)
    .in('status', ['open', 'reviewing'])
    .limit(1)
  if (waiting && waiting.length > 0) return true
  const { error } = await db().from('marketplace_reports').insert({
    reporter_id: input.reporterId,
    target_kind: input.targetKind,
    target_id: input.targetId,
    reason,
    detail: input.detail?.trim().slice(0, 2000) || null,
  })
  return !error
}

/** Reports for the moderation queue, newest first. Defaults to the open + reviewing work. A failed read
 *  THROWS: an empty queue means nothing is waiting, and an outage must not say so. */
export async function listMarketplaceReports(
  opts: { status?: ReportStatus | 'queue'; limit?: number } = {},
): Promise<MarketplaceReport[]> {
  let query = db()
    .from('marketplace_reports')
    .select(COLS)
    .order('created_at', { ascending: false })
    .limit(Math.min(Math.max(opts.limit ?? 100, 1), 300))
  if (opts.status && opts.status !== 'queue') query = query.eq('status', opts.status)
  else if (opts.status === 'queue') query = query.in('status', ['open', 'reviewing'])
  const { data, error } = await query
  if (error) throw new Error(`reports read failed: ${error.message}`)
  return ((data ?? []) as Record<string, unknown>[]).map(rowToReport)
}

export async function reportStatusCounts(): Promise<Record<string, number>> {
  const { data } = await db().from('marketplace_reports').select('status')
  const counts: Record<string, number> = {}
  for (const r of (data ?? []) as { status: string }[]) counts[r.status] = (counts[r.status] ?? 0) + 1
  return counts
}

export async function setReportStatus(id: string, status: ReportStatus): Promise<void> {
  const { error } = await db().from('marketplace_reports').update({ status }).eq('id', id)
  if (error) throw new Error(error.message)
}
