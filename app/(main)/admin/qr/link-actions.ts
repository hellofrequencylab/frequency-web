'use server'

// Admin write-path for managed dynamic codes (`qr_codes`) — the retargetable
// /q/<slug> short links. Service-role writes (RLS denies client access), gated to
// host+. Slugs are auto-generated unless a custom one is given; uniqueness is
// enforced by the unique index (we retry generated collisions, surface custom ones).

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/admin/guard'
import { getCallerProfile } from '@/lib/auth'
import { resolveQrStudio, type QrStudioConfig } from '@/lib/elements/qr-studio'
import { createAdminClient } from '@/lib/supabase/admin'
import { ok, fail, type ActionResult } from '@/lib/action-result'
import {
  generateSlug,
  normalizeSlug,
  isValidSlug,
  isValidTargetUrl,
  type DestinationType,
} from '@/lib/qr/codes'
import { operatorMayEditCode } from '@/lib/qr/code-scope'
import { checkScheduledRedirectMeter } from '@/lib/spaces/counted-meters'
import { parseStyle, type QrStyle } from '@/lib/qr/style'
import { summarizePageScans, type ScanRow } from '@/lib/qr/analytics'
import type { Json } from '@/lib/database.types'

export interface LinkInput {
  title: string
  destination_type: DestinationType
  /** Required when destination_type==='url'; may point anywhere. */
  target_url: string | null
  /** Required when destination_type==='node'. */
  node_id: string | null
  /** Required when destination_type==='circle'. */
  circle_id: string | null
  /** Required when destination_type==='event'. */
  event_id: string | null
  /** Time-aware (url only): after switch_at, resolve to alt_target_url. */
  switch_at: string | null
  alt_target_url: string | null
  /** Custom slug, or null/'' to auto-generate (create) / keep (update). */
  slug: string | null
  partner_id: string | null
  valid_until: string | null
  /** Campaign/source label stamped into first-touch on scan (UTM passthrough). */
  source_tag: string | null
  /** Visual design; sanitized by parseStyle before persisting. */
  style: QrStyle
}

interface CleanLink {
  title: string
  destination_type: DestinationType
  target_url: string | null
  node_id: string | null
  circle_id: string | null
  event_id: string | null
  switch_at: string | null
  alt_target_url: string | null
  partner_id: string | null
  valid_until: string | null
  source_tag: string | null
  style: Json
}

const DESTS: DestinationType[] = ['url', 'node', 'circle', 'event']

function clean(input: LinkInput): CleanLink | string {
  const title = input.title.trim()
  if (!title) return 'Give the code a title.'
  if (!DESTS.includes(input.destination_type)) return 'Pick a destination type.'

  let target_url: string | null = null
  let node_id: string | null = null
  let circle_id: string | null = null
  let event_id: string | null = null
  let switch_at: string | null = null
  let alt_target_url: string | null = null

  if (input.destination_type === 'url') {
    const u = (input.target_url ?? '').trim()
    if (!u) return 'Enter the destination URL.'
    if (!isValidTargetUrl(u)) return 'That doesn’t look like a valid URL.'
    target_url = u
    // Optional time-aware switch — both fields or neither.
    const alt = (input.alt_target_url ?? '').trim()
    if (input.switch_at && alt) {
      if (!isValidTargetUrl(alt)) return 'The “switch to” URL doesn’t look valid.'
      switch_at = input.switch_at
      alt_target_url = alt
    }
  } else if (input.destination_type === 'node') {
    if (!input.node_id) return 'Choose the check-in code to point at.'
    node_id = input.node_id
  } else if (input.destination_type === 'circle') {
    if (!input.circle_id) return 'Choose the circle to join on scan.'
    circle_id = input.circle_id
  } else {
    if (!input.event_id) return 'Choose the event to check in to.'
    event_id = input.event_id
  }

  return {
    title,
    destination_type: input.destination_type,
    target_url,
    node_id,
    circle_id,
    event_id,
    switch_at,
    alt_target_url,
    partner_id: input.partner_id || null,
    valid_until: input.valid_until || null,
    source_tag: input.source_tag?.trim() ? input.source_tag.trim().slice(0, 60) : null,
    style: parseStyle(input.style) as unknown as Json,
  }
}

const UNIQUE_VIOLATION = '23505'
const NOT_YOURS = 'You cannot change this code here. If it belongs to a Space, open that Space’s QR codes.'

export async function createLink(input: LinkInput): Promise<ActionResult<{ id: string; slug: string }>> {
  const { profileId } = await requireAdmin('host', { staff: 'qr' })
  const row = clean(input)
  if (typeof row === 'string') return fail(row)

  const db = createAdminClient()

  // Custom slug: validate + single attempt (collision = a clear message).
  const custom = input.slug ? normalizeSlug(input.slug) : ''
  if (input.slug && !isValidSlug(custom)) {
    return fail('Custom links use letters, numbers, and hyphens (3 to 48 chars).')
  }

  // Generated slug: retry a few collisions (astronomically unlikely, but cheap).
  for (let attempt = 0; attempt < 6; attempt++) {
    const slug = custom || generateSlug()
    const { data, error } = await db
      .from('qr_codes')
      .insert({ ...row, slug, created_by: profileId })
      .select('id, slug')
      .single()
    if (!error && data) {
      revalidatePath('/admin/qr')
      return ok({ id: data.id, slug: data.slug })
    }
    if (error?.code === UNIQUE_VIOLATION) {
      if (custom) return fail('That custom link is already taken.')
      continue // generated collision — try another
    }
    return fail('Could not create the code.')
  }
  return fail('Could not generate a unique link. Try again.')
}

export async function updateLink(id: string, input: LinkInput): Promise<ActionResult> {
  const operator = await requireAdmin('host', { staff: 'qr' })
  if (!(await operatorMayEditCode(id, operator))) return fail(NOT_YOURS)
  const row = clean(input)
  if (typeof row === 'string') return fail(row)

  const db = createAdminClient()

  // Scheduled redirects per Space (space_qr_scheduled_redirects). This studio is the one place a
  // schedule is set today, and staff can set one on a Space's code from here. Only a NEW waiting
  // schedule asks: clearing one, editing a code that already carries a waiting one, and every code
  // outside a Space (platform codes are filed under the root hub, which is never metered) pass.
  if (row.switch_at && row.alt_target_url && new Date(row.switch_at).getTime() > Date.now()) {
    const { data: current } = await db.from('qr_codes').select('space_id, switch_at, alt_target_url').eq('id', id).maybeSingle()
    if (current?.space_id) {
      const waiting = !!current.switch_at && !!current.alt_target_url && new Date(current.switch_at).getTime() > Date.now()
      const meter = await checkScheduledRedirectMeter(current.space_id, { alreadyCounted: waiting })
      if (!meter.ok) return fail(meter.error)
    }
  }

  let slugPatch: { slug?: string } = {}
  if (input.slug) {
    const slug = normalizeSlug(input.slug)
    if (!isValidSlug(slug)) return fail('Custom links use letters, numbers, and hyphens (3 to 48 chars).')
    slugPatch = { slug }
  }

  const { error } = await db.from('qr_codes').update({ ...row, ...slugPatch }).eq('id', id)
  if (error?.code === UNIQUE_VIOLATION) return fail('That custom link is already taken.')
  if (error) return fail('Could not save changes.')

  revalidatePath('/admin/qr')
  return ok()
}

export async function setLinkActive(id: string, active: boolean): Promise<ActionResult> {
  const operator = await requireAdmin('host', { staff: 'qr' })
  if (!(await operatorMayEditCode(id, operator))) return fail(NOT_YOURS)
  const db = createAdminClient()
  const { error } = await db.from('qr_codes').update({ active }).eq('id', id)
  if (error) return fail('Could not update the code status.')
  revalidatePath('/admin/qr')
  return ok()
}

// ── Per-page QR folders (ADR-179) ────────────────────────────────────────────
// A code "owned" by a page: created from that page's Settings panel, pointing back
// at the page, and filed under `page_path` (its Studio folder).

export interface PageQrInput {
  /** The app route this code belongs to (its folder key), e.g. /circles/sunset-skate. */
  pagePath: string
  /** Absolute URL the code resolves to (the page itself). */
  targetUrl: string
  title: string
  style: QrStyle
}

/** Create a styled QR filed under a page's folder. Gated host+ OR staff 'qr'. */
export async function createPageQr(
  input: PageQrInput,
): Promise<ActionResult<{ id: string; slug: string }>> {
  const { profileId } = await requireAdmin('host', { staff: 'qr' })

  const pagePath = input.pagePath.trim()
  if (!pagePath.startsWith('/')) return fail('Pick a page to file this code under.')
  const title = input.title.trim()
  if (!title) return fail('Give the code a title.')
  const target = input.targetUrl.trim()
  if (!isValidTargetUrl(target)) return fail('That doesn’t look like a valid URL.')

  const style = parseStyle(input.style) as unknown as Json
  const db = createAdminClient()

  for (let attempt = 0; attempt < 6; attempt++) {
    const slug = generateSlug()
    const { data, error } = await db
      .from('qr_codes')
      .insert({
        slug,
        title,
        destination_type: 'url',
        target_url: target,
        page_path: pagePath,
        style,
        created_by: profileId,
      })
      .select('id, slug')
      .single()
    if (!error && data) {
      revalidatePath('/admin/qr')
      revalidatePath(pagePath)
      return ok({ id: data.id, slug: data.slug })
    }
    if (error?.code === UNIQUE_VIOLATION) continue // generated collision — retry
    return fail('Could not create the code.')
  }
  return fail('Could not generate a unique link. Try again.')
}

// What the Settings panel shows for this page's scan activity (PX.3): the Studio's
// `qr_scans` rollup (summarizePageScans) scoped to the page's folder.
export interface PageQrScanStats {
  /** How many codes are filed under this page. */
  codeCount: number
  total: number
  unique: number
  lastScanAt: string | null
  /** The page's most-scanned code — its top source/placement. */
  topCode: { title: string; slug: string; total: number } | null
}

const EMPTY_PAGE_QR_STATS: PageQrScanStats = {
  codeCount: 0,
  total: 0,
  unique: 0,
  lastScanAt: null,
  topCode: null,
}

/** Scan rollup for this page's codes (its folder). Gated host+ OR staff 'qr'. */
export async function getPageQrScanStats(pagePath: string): Promise<ActionResult<PageQrScanStats>> {
  await requireAdmin('host', { staff: 'qr' })
  const path = pagePath.trim()
  if (!path.startsWith('/')) return ok(EMPTY_PAGE_QR_STATS)

  const db = createAdminClient()
  const { data: codes, error } = await db
    .from('qr_codes')
    .select('id, slug, title')
    .eq('page_path', path)
  if (error) return fail('Could not load this page’s scan stats.')
  if (!codes || codes.length === 0) return ok(EMPTY_PAGE_QR_STATS)

  const { data: scans, error: scanError } = await db
    .from('qr_scans')
    .select('qr_code_id, profile_id, scanned_at')
    .in('qr_code_id', codes.map((c) => c.id as string))
  if (scanError) return fail('Could not load this page’s scan stats.')

  const summary = summarizePageScans((scans ?? []) as ScanRow[])
  const top = summary.topCode
    ? codes.find((c) => (c.id as string) === summary.topCode?.codeId) ?? null
    : null
  return ok<PageQrScanStats>({
    codeCount: codes.length,
    total: summary.total,
    unique: summary.unique,
    lastScanAt: summary.lastScanAt,
    topCode:
      top && summary.topCode
        ? {
            title: (top.title as string) ?? '',
            slug: (top.slug as string) ?? '',
            total: summary.topCode.total,
          }
        : null,
  })
}

/** Delete a page-filed code. Gated host+ OR staff 'qr'. */
export async function deletePageQr(id: string): Promise<ActionResult> {
  const operator = await requireAdmin('host', { staff: 'qr' })
  if (!(await operatorMayEditCode(id, operator))) return fail(NOT_YOURS)
  const db = createAdminClient()
  const { error } = await db.from('qr_codes').delete().eq('id', id)
  if (error) return fail('Could not delete the code.')
  revalidatePath('/admin/qr')
  return ok()
}

/**
 * The caller's resolved qr-studio ELEMENT config (LIVE-066) for the page QR designer popup
 * (PageQrManager), which mounts deep inside client trees and cannot take it as a server prop the way
 * /admin/qr and /codes do. Same consumption as the Loom picker's loomScopes(): the popup fetches its
 * element config through a server action on mount. Role-gated per feature; FAIL-SAFE to the full config.
 */
export async function getQrStudioConfig(): Promise<QrStudioConfig> {
  const caller = await getCallerProfile()
  return resolveQrStudio({
    viewer: { communityRole: caller?.community_role ?? null, webRole: caller?.webRole ?? null },
  })
}
