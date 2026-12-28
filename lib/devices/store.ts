// COUNTER SCANNERS, the IO half (LIVE-1125, docs/LOYALTY.md "Counter scanners"). Reads and writes on
// scanner_devices and member_cards through the service-role admin client. Both tables are service-role
// only (scripts/table-grants.txt `internal`), so THIS file is the tenancy wall:
//   • the DEVICE side is pinned by the device credential: a device acts only for its own space_id;
//   • the OWNER side runs behind scannerOwnerGate (canEditProfile on the Space AND the per-Space
//     check-in function gate, the one ensureCheckinNode applies before it mints the door node).
//   • the USB CONSOLE (the CyberUnicorn in the admin menu) runs behind consoleStaffGate: platform staff.
// Reads FAIL-SAFE (null / []); writes FAIL-CLOSED on a gate miss. No 'use server' here (it exports
// types and the gate); the owner actions live in ./actions.ts.

import { createAdminClient } from '@/lib/supabase/admin'
import { logAdminAction } from '@/lib/admin/audit'
import { getCallerProfile, getRealCallerWebRole } from '@/lib/auth'
import { getSpaceById } from '@/lib/spaces/store'
import { getSpaceMembership } from '@/lib/spaces/membership'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { isJanitor, isStaff } from '@/lib/core/roles'
import { envFlag } from '@/lib/env/string'
import type { Space } from '@/lib/spaces/types'
import { newCardToken, newDeviceSecret, parseDeviceHeader, secretMatches, sha256Hex, signatureMatches } from './credentials'

/** The launch switch (`SCANNER_DEVICES_ENABLED`, envFlag; gate in docs/RUNBOOKS.md "Counter scanners").
 *  Off: both device endpoints answer 404 (the firmware reads that as "backend not set up"), /c/<token>
 *  goes to /rewards without a lookup, and the owner panel says scanners are not open. */
export function scannerDevicesEnabled(): boolean {
  return envFlag('SCANNER_DEVICES_ENABLED')
}

/** A Space may hold this many live scanners, and a member this many live cards at one Space (and as
 *  many Frequency-wide member cards). */
export const SCANNER_LIMITS = { devicesPerSpace: 10, cardsPerMember: 5, labelMax: 60 } as const

/** The database's own refusal of a card past the cap (trigger member_cards_hold_cap, migration
 *  20270402130000). Counting first and inserting after lets two writers both pass the count, so the
 *  count below is only the early, friendly answer and the trigger is the cap. */
function capRefused(error: { code?: string; message?: string } | null): boolean {
  return error?.code === '23514' && /member_card_cap/.test(error.message ?? '')
}

/** The same for a Space's scanners (trigger scanner_devices_hold_cap, same migration). */
function scannerCapRefused(error: { code?: string; message?: string } | null): boolean {
  return error?.code === '23514' && /scanner_device_cap/.test(error.message ?? '')
}

/** An authenticated device, as the routes consume it. */
export interface ScannerDevice {
  id: string
  spaceId: string
  label: string
}

/**
 * The CyberUnicorn console's gate (LIVE-1180): platform staff only (web_role admin or janitor). The
 * console lives in the admin menu, not on a Space's page, and staff write cards for any Space a
 * member asked at. View-as aware through getCallerProfile, so a janitor previewing a member is refused.
 */
export async function consoleStaffGate(): Promise<{ callerId: string } | null> {
  const caller = await getCallerProfile()
  return caller && isStaff(caller.webRole) ? { callerId: caller.id } : null
}

/**
 * Why consoleStaffGate just said no, in words a staffer can act on (2026-12-07: Daniel, a janitor, was
 * told "Only Frequency staff can program tags." with the console open in front of them). The gate fails
 * for three different reasons and only one of them is "you are not staff":
 *   • the sign-in behind the open page ran out, so the action arrives with no viewer;
 *   • a "view as" preview (set in ANY tab, it is one cookie) strips the staff axis on every page;
 *   • the account really is not platform staff.
 * Call it only after the gate has refused. `what` finishes "Only Frequency staff can …".
 */
export async function consoleStaffRefusal(what: string): Promise<string> {
  const caller = await getCallerProfile()
  if (!caller) return 'Your sign-in ran out while this page was open. Reload the page, sign in again if asked, then try once more.'
  if (isStaff(await getRealCallerWebRole())) {
    return 'You are previewing Frequency as someone else ("view as" is on, maybe from another tab), so staff tools are off. Exit the preview, reload this page, then try again.'
  }
  return `Only Frequency staff can ${what}.`
}

// ── The device side ──────────────────────────────────────────────────────────────────────────────

/**
 * Resolve the `X-Frequency-Device` header to an active device, or null. One indexed read by primary
 * key, then a constant-time compare of sha256(secret). A revoked device, an unknown id and a wrong
 * secret all read the same (null), so the reply never says which part was wrong.
 */
export async function authenticateDevice(header: string | null): Promise<ScannerDevice | null> {
  const parsed = parseDeviceHeader(header)
  if (!parsed) return null
  try {
    const { data } = await createAdminClient()
      .from('scanner_devices')
      .select('id, space_id, label, secret_hash, active')
      .eq('id', parsed.id)
      .maybeSingle()
    if (!data || !data.active || !secretMatches(parsed.secret, data.secret_hash)) return null
    return { id: data.id, spaceId: data.space_id, label: data.label }
  } catch {
    return null
  }
}

/**
 * Resolve a scan relayed through the USB cable (X-Frequency-Device-Id + X-Frequency-Signature) to an
 * active device, or null. The board signed the exact body with a key derived from its secret, so the
 * computer that forwarded it never held the secret. Same one read and same silent null as above.
 */
export async function authenticateSignedDevice(rawId: string | null, signature: string | null, body: string): Promise<ScannerDevice | null> {
  const id = typeof rawId === 'string' ? rawId.trim().toLowerCase() : ''
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) return null
  try {
    const { data } = await createAdminClient()
      .from('scanner_devices')
      .select('id, space_id, label, secret_hash, active')
      .eq('id', id)
      .maybeSingle()
    if (!data || !data.active || !signatureMatches(data.secret_hash, data.id, body, signature)) return null
    return { id: data.id, spaceId: data.space_id, label: data.label }
  } catch {
    return null
  }
}

/** Stamp the device's last contact. Best-effort: a failed stamp never fails the request. */
export async function touchDevice(deviceId: string): Promise<void> {
  try {
    await createAdminClient().from('scanner_devices').update({ last_seen_at: new Date().toISOString() }).eq('id', deviceId)
  } catch {
    /* best-effort */
  }
}

/** A card as the scan needs it. */
interface CardRow {
  id: string
  profileId: string
  spaceId: string | null
  uidHash: string | null
  /** The printed number (LIVE-1282), null on a card minted before numbering. */
  cardNumber: number | null
  /** The Space a Space card is registered to, else null. */
  faceSpaceId: string | null
}

type CardSelect = {
  id: string
  profile_id: string
  space_id: string | null
  uid_hash: string | null
  active: boolean
  card_number?: number | null
  face_space_id?: string | null
}

/** The live card whose token hashes to `tokenHash`, or null. */
export async function findActiveCard(tokenHash: string): Promise<CardRow | null> {
  try {
    const { data } = await createAdminClient()
      .from('member_cards')
      .select('id, profile_id, space_id, uid_hash, active, card_number, face_space_id')
      .eq('token_hash', tokenHash)
      .maybeSingle()
    // card_number and face_space_id are newer than the generated types.
    const row = data as unknown as CardSelect | null
    if (!row || !row.active) return null
    return {
      id: row.id,
      profileId: row.profile_id,
      spaceId: row.space_id,
      uidHash: row.uid_hash,
      cardNumber: row.card_number ?? null,
      faceSpaceId: row.face_space_id ?? null,
    }
  } catch {
    return null
  }
}

/** Bind a chip UID to a card on its first scan. Only fills an empty uid_hash, so a race binds once. */
export async function bindCardUid(cardId: string, uidHash: string): Promise<void> {
  try {
    await createAdminClient().from('member_cards').update({ uid_hash: uidHash }).eq('id', cardId).is('uid_hash', null)
  } catch {
    /* best-effort: the next scan binds it */
  }
}

/** Stamp the card's last use. Best-effort. */
export async function touchCard(cardId: string): Promise<void> {
  try {
    await createAdminClient().from('member_cards').update({ last_used_at: new Date().toISOString() }).eq('id', cardId)
  } catch {
    /* best-effort */
  }
}

/** The member's display name for the device screen, never their handle or anything else. */
export async function readMemberName(profileId: string): Promise<string> {
  try {
    const { data } = await createAdminClient().from('profiles').select('display_name').eq('id', profileId).maybeSingle()
    return data?.display_name?.trim() || 'Member'
  } catch {
    return 'Member'
  }
}

/** The Space's own pin, which a counter scanner is standing on. Null when it has none. */
export async function readSpacePin(spaceId: string): Promise<{ lat: number; lng: number } | null> {
  try {
    const { data } = await createAdminClient().from('spaces').select('latitude, longitude').eq('id', spaceId).maybeSingle()
    const lat = Number(data?.latitude)
    const lng = Number(data?.longitude)
    return data && data.latitude != null && data.longitude != null && Number.isFinite(lat) && Number.isFinite(lng)
      ? { lat, lng }
      : null
  } catch {
    return null
  }
}

type IssueOutcome =
  | { ok: true; token: string; displayName: string }
  | { ok: false; reason: 'unknown_member' | 'too_many_cards' | 'failed' }

/**
 * Mint a card for the member with `handle`, valid at the device's own Space only. The token is
 * returned once and only its hash is stored. A member holds at most SCANNER_LIMITS.cardsPerMember live
 * cards at one Space, so a lost card is replaced, not stockpiled.
 */
export async function issueCardForHandle(device: ScannerDevice, handle: string): Promise<IssueOutcome> {
  try {
    const db = createAdminClient()
    const { data: profile } = await db.from('profiles').select('id, display_name').eq('handle', handle).maybeSingle()
    if (!profile) return { ok: false, reason: 'unknown_member' }
    const { count } = await db
      .from('member_cards')
      .select('id', { count: 'exact', head: true })
      .eq('profile_id', profile.id)
      .eq('space_id', device.spaceId)
      .eq('active', true)
    if ((count ?? 0) >= SCANNER_LIMITS.cardsPerMember) return { ok: false, reason: 'too_many_cards' }
    const token = newCardToken()
    const { error } = await db.from('member_cards').insert({
      profile_id: profile.id,
      space_id: device.spaceId,
      token_hash: sha256Hex(token),
      issued_by: device.id,
    })
    if (capRefused(error)) return { ok: false, reason: 'too_many_cards' }
    if (error) return { ok: false, reason: 'failed' }
    return { ok: true, token, displayName: profile.display_name?.trim() || 'Member' }
  } catch {
    return { ok: false, reason: 'failed' }
  }
}


// ── The owner side ───────────────────────────────────────────────────────────────────────────────

/**
 * The gate every owner read and write runs behind. A write needs canEditProfile on the Space AND the
 * per-Space check-in function (default moderator): the same pair ensureCheckinNode requires to mint
 * the door code a scanner checks members in on. A janitor previewing may READ, never write.
 */
export async function scannerOwnerGate(
  spaceId: string,
  mode: 'read' | 'write',
): Promise<{ space: Space; callerId: string } | null> {
  const caller = await getCallerProfile()
  if (!caller) return null
  const space = await getSpaceById(spaceId)
  if (!space) return null
  const caps = await getSpaceCapabilities(space, caller.id)
  const canWrite = caps.canEditProfile && spaceFunctionAccess(space, 'checkin', caps.role)
  if (mode === 'write') return canWrite ? { space, callerId: caller.id } : null
  return canWrite || isJanitor(caller.webRole) ? { space, callerId: caller.id } : null
}

/** A scanner on the owner's list. */
export interface ScannerDeviceSummary {
  id: string
  label: string
  active: boolean
  createdAt: string
  lastSeenAt: string | null
}

/** A card on the owner's list. */
export interface MemberCardSummary {
  id: string
  memberName: string
  memberHandle: string | null
  issuedByLabel: string | null
  active: boolean
  /** Why an off card is off. Only 'paused_by_member' can be switched back on here
   *  (switchMemberCardBackOn). 'paused_by_space' is a team card the Space switched off with its own
   *  switch under Cards, where it also comes back on (switchSpaceCard in lib/member-cards/store.ts).
   *  An off card with nothing on record reads 'revoked', which is also the answer on a database
   *  without the mark columns (migrations 20270402060100 and 20270402060200). */
  state: 'on' | 'paused_by_member' | 'paused_by_space' | 'revoked' | 'replaced'
  createdAt: string
  lastUsedAt: string | null
}

/** Why each of a Space's off cards is off. Read apart from the list and FAIL-SAFE to nothing, so the
 *  list still loads on a database without the replacement or switch-back-on columns; there every off
 *  card reads as revoked and none is offered back. */
type OffCardState = 'paused_by_member' | 'paused_by_space' | 'replaced'
async function offCardStates(spaceId: string): Promise<Map<string, OffCardState>> {
  const out = new Map<string, OffCardState>()
  try {
    const { data, error } = await createAdminClient()
      .from('member_cards')
      .select('id, replaced_by, paused_by_holder_at' as never)
      .eq('space_id', spaceId)
      .eq('active', false)
      .limit(200)
    // On an error (the columns are not there yet) carry on to the next read; it stands on its own.
    for (const r of (error ? [] : (data ?? [])) as unknown as { id: string; replaced_by: string | null; paused_by_holder_at: string | null }[]) {
      if (r.replaced_by) out.set(r.id, 'replaced')
      else if (r.paused_by_holder_at) out.set(r.id, 'paused_by_member')
    }
  } catch {
    /* fail-safe: no card is offered back */
  }
  // Read apart, so a database without the Space pause column (20270402060200) keeps the answers above.
  try {
    const { data, error } = await createAdminClient()
      .from('member_cards')
      .select('id')
      .eq('space_id', spaceId)
      .eq('active', false)
      .not('paused_by_space_at' as never, 'is', null)
      .limit(200)
    if (!error) for (const r of (data ?? []) as { id: string }[]) if (!out.has(r.id)) out.set(r.id, 'paused_by_space')
  } catch {
    /* fail-safe: the card reads as revoked */
  }
  return out
}

/** The Space's scanners, newest first. Gated read. */
export async function listScannerDevices(spaceId: string): Promise<ScannerDeviceSummary[]> {
  if (!(await scannerOwnerGate(spaceId, 'read'))) return []
  try {
    const { data } = await createAdminClient()
      .from('scanner_devices')
      .select('id, label, active, created_at, last_seen_at')
      .eq('space_id', spaceId)
      .order('created_at', { ascending: false })
      .limit(50)
    return (data ?? []).map((d) => ({
      id: d.id,
      label: d.label,
      active: d.active,
      createdAt: d.created_at,
      lastSeenAt: d.last_seen_at,
    }))
  } catch {
    return []
  }
}

/** The cards issued for this Space, newest first, with the member's name. Gated read. */
export async function listMemberCards(spaceId: string): Promise<MemberCardSummary[]> {
  if (!(await scannerOwnerGate(spaceId, 'read'))) return []
  try {
    const db = createAdminClient()
    const { data } = await db
      .from('member_cards')
      .select('id, profile_id, issued_by, active, created_at, last_used_at')
      .eq('space_id', spaceId)
      .order('created_at', { ascending: false })
      .limit(200)
    const rows = data ?? []
    if (rows.length === 0) return []
    const profileIds = [...new Set(rows.map((r) => r.profile_id))]
    const deviceIds = [...new Set(rows.map((r) => r.issued_by).filter((d): d is string => !!d))]
    const [{ data: people }, { data: devices }, off] = await Promise.all([
      db.from('profiles').select('id, display_name, handle').in('id', profileIds),
      deviceIds.length
        ? db.from('scanner_devices').select('id, label').eq('space_id', spaceId).in('id', deviceIds)
        : Promise.resolve({ data: [] as { id: string; label: string }[] }),
      rows.some((r) => !r.active) ? offCardStates(spaceId) : Promise.resolve(new Map<string, OffCardState>()),
    ])
    const names = new Map((people ?? []).map((p) => [p.id, p]))
    const labels = new Map((devices ?? []).map((d) => [d.id, d.label]))
    return rows.map((r) => ({
      id: r.id,
      memberName: names.get(r.profile_id)?.display_name?.trim() || 'A member',
      memberHandle: names.get(r.profile_id)?.handle ?? null,
      issuedByLabel: r.issued_by ? (labels.get(r.issued_by) ?? null) : null,
      active: r.active,
      state: r.active ? ('on' as const) : (off.get(r.id) ?? ('revoked' as const)),
      createdAt: r.created_at,
      lastUsedAt: r.last_used_at,
    }))
  } catch {
    return []
  }
}

/**
 * Register a scanner for the Space. Returns the device id and the one-time secret, or null on a gate
 * miss, a full Space, or a write error. The secret is never stored or shown again.
 */
export async function registerScannerDevice(
  spaceId: string,
  label: string,
): Promise<{ id: string; secret: string } | 'limit' | null> {
  const gate = await scannerOwnerGate(spaceId, 'write')
  if (!gate) return null
  try {
    const db = createAdminClient()
    const { count } = await db
      .from('scanner_devices')
      .select('id', { count: 'exact', head: true })
      .eq('space_id', spaceId)
      .eq('active', true)
    if ((count ?? 0) >= SCANNER_LIMITS.devicesPerSpace) return 'limit'
    const secret = newDeviceSecret()
    const { data, error } = await db
      .from('scanner_devices')
      .insert({ space_id: spaceId, label, secret_hash: sha256Hex(secret), created_by: gate.callerId })
      .select('id')
      .maybeSingle()
    if (scannerCapRefused(error)) return 'limit'
    if (error || !data) return null
    return { id: data.id, secret }
  } catch {
    return null
  }
}

/** What the console writes (LIVE-1282, docs/LOYALTY.md "Member cards"). A MEMBER card is Frequency-wide
 *  (space_id null: it checks in at every Space's counter scanner) and opens its holder's own face. A SPACE
 *  card is registered to one Space (face_space_id): it opens that Space's face, checks in there only, and
 *  goes to someone on that Space's team. Both carry a printed number. */
export type ConsoleCardKind = 'member' | 'space'

type ConsoleCardOutcome =
  | { ok: true; cardId: string; token: string; displayName: string; cardNumber: number; spaceId: string | null; overridden: ConsoleCardWaivable[] }
  | { ok: false; reason: 'forbidden' | 'unknown_member' | ConsoleCardWaivable | 'no_space' | 'too_many_cards' | 'unfinished' | 'failed' }

/** The membership checks staff may override on the console (STAFF-CARD-OVERRIDE): a member card for
 *  someone not on Crew, or a Space card for someone not on that Space's team. Every override is written
 *  to admin_audit_log as `member_card.staff_override`. The staff gate, the card cap and the numbering
 *  are never waived. */
type ConsoleCardWaivable = 'not_crew' | 'not_space_staff'

/** Whether the profile is on the Space's team: its owner, or an active member above viewer. */
async function onSpaceTeam(spaceId: string, profileId: string): Promise<boolean> {
  const space = await getSpaceById(spaceId)
  if (!space) return false
  if (space.ownerProfileId === profileId) return true
  const m = await getSpaceMembership(spaceId, profileId)
  return !!m && m.status === 'active' && m.role !== 'viewer'
}

/**
 * Mint a card from the CyberUnicorn console (plugged into a staff member's computer over USB) for the
 * member with `handle`. Staff only (consoleStaffGate). A member card needs the holder to be Crew (owner
 * ruling 2026-10-22, isCrewMember) and is minted with space_id null; a Space card needs a Space and a
 * holder on its team, and is minted with space_id and face_space_id both set to it. Either one takes the
 * next Frequency-wide number from next_member_card_number() (never reissued, so a discarded mint burns
 * its number). The per-member cap (SCANNER_LIMITS.cardsPerMember) counts live cards in the same scope:
 * the Frequency-wide ones together, or one Space's. `issued_by` stays null because no registered scanner
 * minted it. The browser writes `SITE_URL/c/<token>` to the card, then binds the chip UID
 * (bindConsoleCard) or, if the write failed, discards the row (discardConsoleCard), so a card that never
 * left the reader is not left live. With `override` true, staff write past the Crew and Space team
 * checks (ConsoleCardWaivable), and the mint is logged to the admin audit log.
 */
export async function issueCardFromConsole(
  kind: ConsoleCardKind,
  spaceId: string | null,
  handle: string,
  override = false,
): Promise<ConsoleCardOutcome> {
  const gate = await consoleStaffGate()
  if (!gate) return { ok: false, reason: 'forbidden' }
  if (kind === 'space' && !spaceId) return { ok: false, reason: 'no_space' }
  const scope = kind === 'space' ? spaceId : null
  try {
    const db = createAdminClient()
    const { data: profile } = await db.from('profiles').select('id, display_name').eq('handle', handle).maybeSingle()
    if (!profile) return { ok: false, reason: 'unknown_member' }
    const overridden: ConsoleCardWaivable[] = []
    if (kind === 'member') {
      // Imported here: lib/member-cards/store imports this file, so a static import would be a cycle.
      const { isCrewMember } = await import('@/lib/member-cards/store')
      if (!(await isCrewMember(profile.id))) {
        if (!override) return { ok: false, reason: 'not_crew' }
        overridden.push('not_crew')
      }
    }
    if (scope && !(await onSpaceTeam(scope, profile.id))) {
      if (!override) return { ok: false, reason: 'not_space_staff' }
      overridden.push('not_space_staff')
    }
    // A card this staffer started for this member and scope and never finished (a reload, a second
    // tab) is finished or abandoned first, so the member does not end with two. Read before a number
    // is taken; the index from migration 20270402130200 decides when two consoles ask at one moment.
    // On a database without that migration the read errors and the card is written as before.
    const mine = unfinishedConsoleCards(db, gate.callerId).eq('profile_id', profile.id)
    const { data: open } = await (scope ? mine.eq('space_id', scope) : mine.is('space_id', null)).limit(1)
    if (((open as unknown[] | null) ?? []).length > 0) return { ok: false, reason: 'unfinished' }
    const live = db.from('member_cards').select('id', { count: 'exact', head: true }).eq('profile_id', profile.id).eq('active', true)
    const { count } = await (scope ? live.eq('space_id', scope) : live.is('space_id', null))
    if ((count ?? 0) >= SCANNER_LIMITS.cardsPerMember) return { ok: false, reason: 'too_many_cards' }
    // The one numbering writer (migration 20270346024000).
    const { data: num, error: numError } = await db.rpc('next_member_card_number')
    const cardNumber = Number(num)
    if (numError || !Number.isInteger(cardNumber) || cardNumber < 1) return { ok: false, reason: 'failed' }
    const token = newCardToken()
    const row = { profile_id: profile.id, space_id: scope, face_space_id: scope, card_number: cardNumber, token_hash: sha256Hex(token), issued_by: null }
    const write = (r: Record<string, unknown>) => db.from('member_cards').insert(r as never).select('id').maybeSingle()
    let { data, error } = await write({ ...row, console_minted_by: gate.callerId })
    // No console_minted_by column yet (migration 20270402130200 not applied): the card as it was.
    if (consoleColumnMissing(error)) ({ data, error } = await write(row))
    if (unfinishedRefused(error)) return { ok: false, reason: 'unfinished' }
    if (capRefused(error)) return { ok: false, reason: 'too_many_cards' }
    if (error || !data) return { ok: false, reason: 'failed' }
    if (overridden.length) {
      await logAdminAction({
        actorId: gate.callerId,
        action: 'member_card.staff_override',
        targetType: 'member_card',
        targetId: data.id,
        detail: { overridden, kind, handle, profile_id: profile.id, space_id: scope, card_number: cardNumber },
      })
    }
    return { ok: true, cardId: data.id, token, displayName: profile.display_name?.trim() || 'Member', cardNumber, spaceId: scope, overridden }
  } catch {
    return { ok: false, reason: 'failed' }
  }
}

/** Bind the chip the console just wrote to its card, so a copy on another chip is refused at the
 *  counter. Fills an empty uid_hash only, scoped by the card's space_id (null for a member card).
 *  True only when the card now holds this chip: an unknown card, a card in another scope or one bound
 *  to a different chip is a failure. A resend after a lost reply finds its own chip there and is done. */
export async function bindConsoleCard(spaceId: string | null, cardId: string, uidHash: string, linkHash: string | null = null): Promise<boolean> {
  if (!(await consoleStaffGate())) return false
  try {
    const db = createAdminClient()
    let q = db.from('member_cards').update({ uid_hash: uidHash }).eq('id', cardId).is('uid_hash', null)
    // The link this console wrote. A console whose link was replaced (the card was taken over from
    // another console, resumeConsoleCard) holds a chip with a dead link and locks nothing.
    if (linkHash) q = q.eq('token_hash', linkHash)
    const { data, error } = await (spaceId ? q.eq('space_id', spaceId) : q.is('space_id', null)).select('id')
    if (error) return false
    if (((data as unknown[] | null) ?? []).length > 0) return true
    let held = db.from('member_cards').select('id').eq('id', cardId).eq('uid_hash', uidHash)
    if (linkHash) held = held.eq('token_hash', linkHash)
    const { data: same } = await (spaceId ? held.eq('space_id', spaceId) : held.is('space_id', null)).maybeSingle()
    return !!same
  } catch {
    return false
  }
}

/** Remove a console-minted card whose write never landed. Only an unbound, never-used, console-minted
 *  row goes, so this can never delete a card that is out in the world. Scoped like bindConsoleCard.
 *  With `linkHash` (the link this console wrote) a console whose link was replaced deletes nothing. */
export async function discardConsoleCard(spaceId: string | null, cardId: string, linkHash: string | null = null): Promise<boolean> {
  if (!(await consoleStaffGate())) return false
  try {
    let q = createAdminClient()
      .from('member_cards')
      .delete()
      .eq('id', cardId)
      .is('issued_by', null)
      .is('uid_hash', null)
      .is('last_used_at', null)
    if (linkHash) q = q.eq('token_hash', linkHash)
    const { error } = await (spaceId ? q.eq('space_id', spaceId) : q.is('space_id', null))
    return !error
  } catch {
    return false
  }
}

// ── A console card that was started and not finished (migration 20270402130200) ─────────────────
// The console returns a card's link once and stores only its hash, so a page that reloads between
// "make the card" and "lock the chip" cannot write that link again. The staffer who started the card
// can still FINISH it (the same row gets a new link, written to the card on the reader) or ABANDON
// it (the row is deleted). Nothing new is stored but the staffer's id on the row. Staff only, and
// only the staffer's own card: another staffer, a locked card, a card that was ever tapped and a
// card a counter scanner issued are never matched.

const consoleColumnMissing = (error: { code?: string; message?: string } | null): boolean =>
  (error?.code === '42703' || error?.code === 'PGRST204') && /console_minted_by/.test(error?.message ?? '')

/** The database refused a second unfinished card from the same staffer for the same member and scope. */
function unfinishedRefused(error: { code?: string; message?: string } | null): boolean {
  return error?.code === '23505' && /member_cards_one_unfinished_console_idx/.test(error.message ?? '')
}

/** The one definition of "unfinished": live, made at a console by this staffer, no chip locked, never tapped. */
function unfinishedConsoleCards(db: ReturnType<typeof createAdminClient>, staffId: string) {
  return db
    .from('member_cards')
    .select('id, profile_id, space_id, card_number, created_at')
    .eq('console_minted_by' as never, staffId as never)
    .eq('active', true)
    .is('issued_by', null)
    .is('uid_hash', null)
    .is('last_used_at', null)
}

interface UnfinishedConsoleCard {
  cardId: string
  /** The scope to hand back to finish or abandon it: null for a member card. */
  spaceId: string | null
  spaceName: string | null
  memberName: string
  memberHandle: string | null
  cardNumber: number | null
  startedAt: string
}

/** The calling staffer's own unfinished console cards, oldest first. Empty for anyone who is not
 *  platform staff, on any error, and on a database without the migration. */
export async function listUnfinishedConsoleCards(): Promise<UnfinishedConsoleCard[]> {
  const gate = await consoleStaffGate()
  if (!gate) return []
  try {
    const db = createAdminClient()
    const { data, error } = await unfinishedConsoleCards(db, gate.callerId).order('created_at', { ascending: true }).limit(20)
    if (error) return []
    const rows = (data ?? []) as unknown as { id: string; profile_id: string; space_id: string | null; card_number: number | null; created_at: string }[]
    if (rows.length === 0) return []
    const spaceIds = [...new Set(rows.map((r) => r.space_id).filter((id): id is string => !!id))]
    const [{ data: people }, { data: spaces }] = await Promise.all([
      db.from('profiles').select('id, display_name, handle').in('id', [...new Set(rows.map((r) => r.profile_id))]),
      spaceIds.length ? db.from('spaces').select('id, name, brand_name').in('id', spaceIds) : Promise.resolve({ data: [] as { id: string; name: string | null; brand_name: string | null }[] }),
    ])
    const names = new Map((people ?? []).map((p) => [p.id, p]))
    const places = new Map((spaces ?? []).map((sp) => [sp.id, sp.brand_name?.trim() || sp.name?.trim() || 'Space']))
    return rows.map((r) => ({
      cardId: r.id,
      spaceId: r.space_id,
      spaceName: r.space_id ? (places.get(r.space_id) ?? 'Space') : null,
      memberName: names.get(r.profile_id)?.display_name?.trim() || 'Member',
      memberHandle: names.get(r.profile_id)?.handle ?? null,
      cardNumber: r.card_number,
      startedAt: r.created_at,
    }))
  } catch {
    return []
  }
}

type ResumeConsoleCardOutcome =
  | { ok: true; cardId: string; token: string; displayName: string; cardNumber: number | null; spaceId: string | null }
  | { ok: false; reason: 'forbidden' | 'gone' | 'failed' }

/**
 * Finish a card the calling staffer started: the SAME row gets a new link, returned once like a new
 * card's, and the link from before stops working (it may be on a chip from the interrupted write).
 * One statement, so of two consoles pressing at the same moment the later link wins and the other
 * console's chip is never locked (bindConsoleCard checks the link). 'gone' when there is no such
 * unfinished card of theirs in that scope: locked, tapped, switched off, abandoned or someone else's.
 */
export async function resumeConsoleCard(spaceId: string | null, cardId: string): Promise<ResumeConsoleCardOutcome> {
  const gate = await consoleStaffGate()
  if (!gate) return { ok: false, reason: 'forbidden' }
  try {
    const db = createAdminClient()
    const token = newCardToken()
    const q = db
      .from('member_cards')
      .update({ token_hash: sha256Hex(token) })
      .eq('id', cardId)
      .eq('console_minted_by' as never, gate.callerId as never)
      .eq('active', true)
      .is('issued_by', null)
      .is('uid_hash', null)
      .is('last_used_at', null)
    const { data, error } = await (spaceId ? q.eq('space_id', spaceId) : q.is('space_id', null)).select('id, profile_id, card_number')
    if (error) return { ok: false, reason: 'failed' }
    const row = ((data ?? []) as unknown as { id: string; profile_id: string; card_number: number | null }[])[0]
    if (!row) return { ok: false, reason: 'gone' }
    const { data: profile } = await db.from('profiles').select('display_name').eq('id', row.profile_id).maybeSingle()
    return { ok: true, cardId: row.id, token, displayName: profile?.display_name?.trim() || 'Member', cardNumber: row.card_number, spaceId }
  } catch {
    return { ok: false, reason: 'failed' }
  }
}

/** Whether the card still holds this link. False once the card was taken over from another console
 *  (or is gone). Staff only; anyone else reads false. */
export async function consoleCardHoldsLink(cardId: string, linkHash: string): Promise<boolean> {
  if (!(await consoleStaffGate())) return false
  try {
    const { data } = await createAdminClient().from('member_cards').select('id').eq('id', cardId).eq('token_hash', linkHash).maybeSingle()
    return !!data
  } catch {
    return false
  }
}

/** Abandon a card the calling staffer started: the row is deleted. 'gone' when nothing matched, which
 *  is also the answer for a second press and for a card that was locked or tapped in the meantime. */
export async function abandonConsoleCard(spaceId: string | null, cardId: string): Promise<'ok' | 'forbidden' | 'gone' | 'failed'> {
  const gate = await consoleStaffGate()
  if (!gate) return 'forbidden'
  try {
    const q = createAdminClient()
      .from('member_cards')
      .delete()
      .eq('id', cardId)
      .eq('console_minted_by' as never, gate.callerId as never)
      .is('issued_by', null)
      .is('uid_hash', null)
      .is('last_used_at', null)
    const { data, error } = await (spaceId ? q.eq('space_id', spaceId) : q.is('space_id', null)).select('id')
    if (error) return 'failed'
    return ((data as unknown[] | null) ?? []).length > 0 ? 'ok' : 'gone'
  } catch {
    return 'failed'
  }
}

/**
 * Mint the card link a PRINTED card carries (LIVE-4886): the InstantCard QR prints `SITE_URL/c/<token>`.
 * Staff only (consoleStaffGate), from the printed card queue. A Frequency-wide card (space_id null) or,
 * for a Business card, the owner's Space card (space_id and face_space_id both the Space). Same
 * numbering writer and per-member cap as the console; no console_minted_by, because no chip is being
 * written at this computer, so it never shows as an unfinished console card. Null on any refusal.
 */
export async function mintPrintedCardLink(profileId: string, spaceId: string | null): Promise<{ cardId: string; token: string; cardNumber: number } | null> {
  if (!(await consoleStaffGate())) return null
  try {
    const db = createAdminClient()
    const live = db.from('member_cards').select('id', { count: 'exact', head: true }).eq('profile_id', profileId).eq('active', true)
    const { count } = await (spaceId ? live.eq('space_id', spaceId) : live.is('space_id', null))
    if ((count ?? 0) >= SCANNER_LIMITS.cardsPerMember) return null
    const { data: num, error: numError } = await db.rpc('next_member_card_number')
    const cardNumber = Number(num)
    if (numError || !Number.isInteger(cardNumber) || cardNumber < 1) return null
    const token = newCardToken()
    const { data, error } = await db
      .from('member_cards')
      .insert({ profile_id: profileId, space_id: spaceId, face_space_id: spaceId, card_number: cardNumber, token_hash: sha256Hex(token), issued_by: null } as never)
      .select('id')
      .maybeSingle()
    return error || !data ? null : { cardId: String((data as { id: string }).id), token, cardNumber }
  } catch {
    return null
  }
}

/** Switch off the link of a printed card that was cancelled before it was sent (never printed, never
 *  handed out). Staff only. Only a card nobody has tapped yet. */
export async function retirePrintedCardLink(cardId: string): Promise<boolean> {
  if (!(await consoleStaffGate())) return false
  try {
    const { error } = await createAdminClient()
      .from('member_cards')
      .update({ active: false, revoked_at: new Date().toISOString() } as never)
      .eq('id', cardId)
      .is('last_used_at', null)
    return !error
  } catch {
    return false
  }
}

/**
 * Register a counter scanner for any Space from the CyberUnicorn console, so staff can make the board
 * plugged into their computer that Space's scanner and hand it the secret over USB (build plan phase 3).
 * Staff only (consoleStaffGate). Same per-Space cap and one-time secret as the owner path.
 */
export async function registerScannerFromConsole(
  spaceId: string,
  label: string,
): Promise<{ id: string; secret: string } | 'forbidden' | 'limit' | null> {
  const gate = await consoleStaffGate()
  if (!gate) return 'forbidden'
  try {
    const db = createAdminClient()
    const { count } = await db
      .from('scanner_devices')
      .select('id', { count: 'exact', head: true })
      .eq('space_id', spaceId)
      .eq('active', true)
    if ((count ?? 0) >= SCANNER_LIMITS.devicesPerSpace) return 'limit'
    const secret = newDeviceSecret()
    const { data, error } = await db
      .from('scanner_devices')
      .insert({ space_id: spaceId, label, secret_hash: sha256Hex(secret), created_by: gate.callerId })
      .select('id')
      .maybeSingle()
    if (scannerCapRefused(error)) return 'limit'
    if (error || !data) return null
    return { id: data.id, secret }
  } catch {
    return null
  }
}

/** Which Space a board's scanner id belongs to, for the console's status line. Staff only. */
export async function describeScannerForConsole(deviceId: string): Promise<{ spaceId: string; spaceName: string; label: string; active: boolean } | null> {
  if (!(await consoleStaffGate())) return null
  try {
    const { data } = await createAdminClient()
      .from('scanner_devices')
      .select('space_id, label, active, spaces(name, brand_name)')
      .eq('id', deviceId)
      .maybeSingle()
    if (!data) return null
    const sp = data.spaces as unknown as { name: string | null; brand_name: string | null } | null
    return { spaceId: data.space_id, spaceName: sp?.brand_name?.trim() || sp?.name?.trim() || 'Space', label: data.label, active: data.active }
  } catch {
    return null
  }
}

/** Revoke a scanner from the console when its board forgets the setup. Staff only. */
export async function revokeScannerFromConsole(deviceId: string): Promise<boolean> {
  if (!(await consoleStaffGate())) return false
  try {
    const { error } = await createAdminClient()
      .from('scanner_devices')
      .update({ active: false, revoked_at: new Date().toISOString() })
      .eq('id', deviceId)
      .eq('active', true)
    return !error
  } catch {
    return false
  }
}

/** Revoke one of the Space's scanners. Its next request is refused. Scoped by space_id. */
export async function revokeScannerDevice(spaceId: string, deviceId: string): Promise<boolean> {
  if (!(await scannerOwnerGate(spaceId, 'write'))) return false
  try {
    const { error } = await createAdminClient()
      .from('scanner_devices')
      .update({ active: false, revoked_at: new Date().toISOString() })
      .eq('id', deviceId)
      .eq('space_id', spaceId)
    return !error
  } catch {
    return false
  }
}

/** Revoke one of the Space's cards. Scoped by space_id, so a Frequency-wide card is never touched here. */
export async function revokeMemberCard(spaceId: string, cardId: string): Promise<boolean> {
  if (!(await scannerOwnerGate(spaceId, 'write'))) return false
  try {
    const { error } = await createAdminClient()
      .from('member_cards')
      .update({ active: false, revoked_at: new Date().toISOString() })
      .eq('id', cardId)
      .eq('space_id', spaceId)
    return !error
  } catch {
    return false
  }
}

/** What switchMemberCardBackOn answers. Everything but 'ok' changed nothing. */
type SwitchCardOnOutcome = 'ok' | 'forbidden' | 'not_found' | 'replaced' | 'revoked' | 'cap' | 'failed'

const SWITCH_ON_ANSWERS: readonly SwitchCardOnOutcome[] = ['ok', 'not_found', 'replaced', 'revoked', 'cap']

/**
 * Switch back on one of the Space's cards that its HOLDER switched off (owner decision 6A, 21 Dec).
 * The gate is the one revoking a card uses, read on this call: the Space's own team with the check-in
 * role, so a staffer whose seat was removed after the page loaded changes nothing, and neither does
 * another Space's staff, the card's holder or platform staff looking in. The database function
 * (space_switch_member_card_on, migration 20270402060100) then does the rest in one step under a row
 * lock: the card must be this Space's, not replaced, and switched off by its holder (a card the Space
 * revoked stays off for good); the member's live cards here stay within SCANNER_LIMITS.cardsPerMember;
 * the staffer is recorded on the card. A card that is already on answers 'ok', so a second press, or a
 * second staffer at the same moment, is safe.
 */
export async function switchMemberCardBackOn(spaceId: string, cardId: string): Promise<SwitchCardOnOutcome> {
  const gate = await scannerOwnerGate(spaceId, 'write')
  if (!gate) return 'forbidden'
  try {
    const { data, error } = await createAdminClient().rpc('space_switch_member_card_on' as never, { p_card: cardId, p_space: spaceId, p_actor: gate.callerId } as never)
    if (capRefused(error)) return 'cap'
    if (error) return 'failed'
    const answer = data as unknown as SwitchCardOnOutcome
    return SWITCH_ON_ANSWERS.includes(answer) ? answer : 'failed'
  } catch {
    return 'failed'
  }
}
