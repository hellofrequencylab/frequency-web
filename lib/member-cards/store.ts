// MEMBER CARDS, the IO half (LIVE-1282, ADR-1874, docs/LOYALTY.md "Member cards"). card_faces and
// card_taps are service-role only (scripts/table-grants.txt `internal`), like member_cards, so THIS file
// is the tenancy wall: a member reads and writes only their own face, a Space face is written behind the
// Space owner gate the loyalty program uses, and the tap path reads one card by its token hash. Reads
// FAIL-SAFE (null / [] / the default face); writes FAIL-CLOSED. No 'use server' here; the actions are
// ./actions.ts. The switch is the counter scanners' one (`SCANNER_DEVICES_ENABLED`): cards are the
// same member_cards rows.

import { createAdminClient } from '@/lib/supabase/admin'
import { getMyProfileId } from '@/lib/auth'
import { effectiveTierFor } from '@/lib/billing/crew-grants'
import { normalizeCardToken, sha256Hex } from '@/lib/devices/credentials'
import { scannerDevicesEnabled } from '@/lib/devices/store'
import { loyaltyOwnerGate } from '@/lib/loyalty/store'
import { cardEdition, faceRow, readFace, type CardFace, type CardOwner } from './face'
import { saveFaceRow } from './save-face-row'

/** On with the counter scanners: a member card is a member_cards row either way. */
export function memberCardsEnabled(): boolean {
  return scannerDevicesEnabled()
}

// The new tables are not in the generated types yet; the repo convention is an untyped handle.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function db(): any {
  return createAdminClient()
}

// ── Crew ─────────────────────────────────────────────────────────────────────────────────────────

/** Whether this member may GET a card: Crew, by the real effective tier (owner ruling 2026-10-22).
 *  Holding and controlling a card needs no tier, so a lapsed member can still pause theirs. */
export async function isCrewMember(profileId: string): Promise<boolean> {
  try {
    const { data } = await db().from('profiles').select('membership_tier').eq('id', profileId).maybeSingle()
    return (await effectiveTierFor(profileId, (data?.membership_tier as string | null) ?? null)).tier === 'crew'
  } catch {
    return false
  }
}

// ── Faces ────────────────────────────────────────────────────────────────────────────────────────

const FACE_COLS = 'mode, link_url, show_phone, show_email, show_links, swap_back, paused, cardholder_perk'

/** A member's face, or the default. Server-only callers (the tap route, the member's own editor). */
export async function readMemberFace(profileId: string): Promise<CardFace> {
  try {
    const { data } = await db().from('card_faces').select(FACE_COLS).eq('profile_id', profileId).maybeSingle()
    return { ...readFace(data), cardholderPerk: null }
  } catch {
    return readFace(null)
  }
}

/** A Space's face, or the default. Not gated: it holds nothing private (the Space page prints the perk). */
export async function readSpaceFace(spaceId: string): Promise<CardFace> {
  try {
    const { data } = await db().from('card_faces').select(FACE_COLS).eq('space_id', spaceId).maybeSingle()
    return readFace(data)
  } catch {
    return readFace(null)
  }
}

/** The signed-in member saves their own face. */
export async function writeMyFace(face: CardFace): Promise<CardFace | null> {
  const profileId = await getMyProfileId()
  if (!profileId) return null
  try {
    const row = { ...faceRow({ ...face, cardholderPerk: null }), profile_id: profileId, updated_at: new Date().toISOString() }
    if (!(await saveFaceRow(() => db().from('card_faces'), 'profile_id', profileId, row))) return null
    return readMemberFace(profileId)
  } catch {
    return null
  }
}

/** A Space's face, behind the Space owner gate (canEditProfile, or a janitor). */
export async function writeSpaceFace(spaceId: string, face: CardFace): Promise<CardFace | null> {
  if (!(await loyaltyOwnerGate(spaceId))) return null
  try {
    const row = { ...faceRow(face), space_id: spaceId, updated_at: new Date().toISOString() }
    if (!(await saveFaceRow(() => db().from('card_faces'), 'space_id', spaceId, row))) return null
    return readSpaceFace(spaceId)
  } catch {
    return null
  }
}

// ── Cards ────────────────────────────────────────────────────────────────────────────────────────

/** A card as its owner's list shows it. */
export interface OwnedCard {
  id: string
  cardNumber: number | null
  edition: 'founders' | 'crew'
  /** The Space it checks in at, or null for every Space. */
  spaceName: string | null
  active: boolean
  createdAt: string
  lastUsedAt: string | null
  /** A Space issued it for its own counter (space_id set). The holder may switch it off, and only
   *  the Space switches it back on. */
  spaceIssued: boolean
  /** Staff replaced it with another card. It stays off for good. */
  replaced: boolean
  /** It is off because its holder switched it off (not the Space). For a Space-issued card that is
   *  the one case the Space can switch back on. False when unknown. */
  pausedByHolder: boolean
  /** The Space's own list only: this team card is off and its Space did not switch it off with its own
   *  switch, so it was revoked (Counter scanners, "It stops working for good") and the switch does not
   *  bring it back. False when unknown (a database without migration 20270402060200). */
  revokedBySpace?: boolean
}

type CardListRow = {
  id: string
  card_number: number | null
  space_id: string | null
  active: boolean
  created_at: string
  last_used_at: string | null
}

/** The ids, among one owner's cards, that staff have replaced. Read apart from the list and FAIL-SAFE
 *  to none, so the list still loads on a database without the replacement columns (migration
 *  20270402060000); there the database has no replaced cards to mark. */
async function replacedCardIds(heldBy: 'profile_id' | 'face_space_id', id: string): Promise<Set<string>> {
  try {
    const { data, error } = await db().from('member_cards').select('id').eq(heldBy, id).not('replaced_by', 'is', null)
    return new Set(error ? [] : ((data ?? []) as { id: string }[]).map((r) => r.id))
  } catch {
    return new Set()
  }
}

/** The ids, among one owner's off cards, that the holder switched off themselves. FAIL-SAFE to none,
 *  like replacedCardIds, for a database without the switch-back-on columns (migration 20270402060100). */
async function holderPausedCardIds(heldBy: 'profile_id' | 'face_space_id', id: string): Promise<Set<string>> {
  try {
    const { data, error } = await db().from('member_cards').select('id').eq(heldBy, id).eq('active', false).not('paused_by_holder_at', 'is', null)
    return new Set(error ? [] : ((data ?? []) as { id: string }[]).map((r) => r.id))
  } catch {
    return new Set()
  }
}

/** The ids, among a Space's off team cards, that the Space switched off with its own switch. Null when
 *  that cannot be told (a database without the Space pause column, migration 20270402060200), so the
 *  list then claims nothing about a revoke. */
async function spacePausedCardIds(spaceId: string): Promise<Set<string> | null> {
  try {
    const { data, error } = await db().from('member_cards').select('id').eq('face_space_id', spaceId).eq('active', false).not('paused_by_space_at', 'is', null)
    return error ? null : new Set(((data ?? []) as { id: string }[]).map((r) => r.id))
  } catch {
    return null
  }
}

async function toOwnedCards(rows: CardListRow[], replaced: Set<string>, paused: Set<string> = new Set(), spacePaused: Set<string> | null = null): Promise<OwnedCard[]> {
  const spaceIds = [...new Set(rows.map((r) => r.space_id).filter((v): v is string => !!v))]
  const names = new Map<string, string>()
  if (spaceIds.length) {
    const { data } = await db().from('spaces').select('id, name, brand_name').in('id', spaceIds)
    for (const s of (data ?? []) as { id: string; name: string; brand_name: string | null }[]) names.set(s.id, s.brand_name ?? s.name)
  }
  return rows.map((r) => ({
    id: r.id,
    cardNumber: r.card_number,
    edition: cardEdition(r.card_number),
    spaceName: r.space_id ? (names.get(r.space_id) ?? 'A Space') : null,
    active: !!r.active,
    createdAt: r.created_at,
    lastUsedAt: r.last_used_at,
    spaceIssued: !!r.space_id,
    replaced: replaced.has(r.id),
    pausedByHolder: !r.active && paused.has(r.id),
    revokedBySpace: spacePaused !== null && !r.active && !replaced.has(r.id) && !spacePaused.has(r.id),
  }))
}

const CARD_LIST_COLS = 'id, card_number, space_id, active, created_at, last_used_at'

/** The member's own cards (not the ones registered to a Space), newest first. */
export async function listMyCards(profileId: string): Promise<OwnedCard[]> {
  try {
    const [{ data }, replaced, paused] = await Promise.all([
      db()
        .from('member_cards')
        .select(CARD_LIST_COLS)
        .eq('profile_id', profileId)
        .is('face_space_id', null)
        .order('created_at', { ascending: false })
        .limit(20),
      replacedCardIds('profile_id', profileId),
      holderPausedCardIds('profile_id', profileId),
    ])
    return toOwnedCards((data ?? []) as CardListRow[], replaced, paused)
  } catch {
    return []
  }
}

/** The cards registered to a Space, behind the Space owner gate. */
export async function listSpaceCards(spaceId: string): Promise<OwnedCard[]> {
  if (!(await loyaltyOwnerGate(spaceId))) return []
  try {
    const [{ data }, replaced, spacePaused] = await Promise.all([
      db()
        .from('member_cards')
        .select(CARD_LIST_COLS)
        .eq('face_space_id', spaceId)
        .order('created_at', { ascending: false })
        .limit(50),
      replacedCardIds('face_space_id', spaceId),
      spacePausedCardIds(spaceId),
    ])
    return toOwnedCards((data ?? []) as CardListRow[], replaced, new Set(), spacePaused)
  } catch {
    return []
  }
}

/** What a card switch answers. 'cap': the member already holds the most live cards allowed. 'revoked':
 *  a Space asked to switch on a team card it had revoked, and a revoke is for good. */
type CardSwitchOutcome = 'ok' | 'cap' | 'revoked' | 'failed'

type DbError = { code?: string; message?: string } | null

/** The database's own refusal of a card switched on past the cap (trigger member_cards_hold_cap,
 *  migrations 20270402130000 and 20270402130100). */
const capRefused = (error: DbError): boolean => error?.code === '23514' && /member_card_cap/.test(error.message ?? '')
/** The database does not have a column the write named (a drafted migration is not applied there). */
const columnMissing = (error: DbError): boolean => error?.code === '42703' || error?.code === 'PGRST204'

/**
 * Pause or un-pause one of the member's own cards (the lost-card switch for a single card). The scope
 * is the list's: a card registered to a Space (face_space_id) is the Space's to switch, never its
 * holder's. Off works on any other card the member holds, and leaves the holder's mark
 * (paused_by_holder_at) so that, for a card a Space issued, that Space can switch it back on
 * (switchMemberCardBackOn in lib/devices/store.ts). The mark is written only while the card is on, so
 * pressing off on a card the Space already revoked never turns the revoke into a pause. On works only
 * on a Frequency-wide card (space_id null): a holder must not undo a Space's revocation. A replaced
 * card is refused by the database (member_cards_replaced_stays_off), and so is a card switched on past
 * the cap ('cap'). 'ok' only when a card of theirs is in the asked state, so another member's card id
 * reads as a failure, not a silent success.
 */
export async function switchMyCard(cardId: string, active: boolean): Promise<CardSwitchOutcome> {
  const profileId = await getMyProfileId()
  if (!profileId) return 'failed'
  try {
    if (active) {
      const { data, error } = await db()
        .from('member_cards')
        .update({ active: true, revoked_at: null })
        .eq('id', cardId)
        .eq('profile_id', profileId)
        .is('face_space_id', null)
        .is('space_id', null)
        .select('id')
      if (capRefused(error)) return 'cap'
      return !error && ((data as unknown[] | null)?.length ?? 0) > 0 ? 'ok' : 'failed'
    }
    const now = new Date().toISOString()
    const off = (mark: boolean) =>
      db()
        .from('member_cards')
        .update(mark ? { active: false, revoked_at: now, paused_by_holder_at: now } : { active: false, revoked_at: now })
        .eq('id', cardId)
        .eq('profile_id', profileId)
        .is('face_space_id', null)
        .eq('active', true)
        .select('id')
    let { data, error } = await off(true)
    // The lost-card switch must work whether or not the drafted column exists yet.
    if (columnMissing(error)) ({ data, error } = await off(false))
    if (error) return 'failed'
    if (((data as unknown[] | null)?.length ?? 0) > 0) return 'ok'
    // No live card of theirs matched. Already off (a second press) is what they asked for.
    const { data: held } = await db().from('member_cards').select('id').eq('id', cardId).eq('profile_id', profileId).is('face_space_id', null).eq('active', false).maybeSingle()
    return held ? 'ok' : 'failed'
  } catch {
    return 'failed'
  }
}

/** switchMyCard as a yes or no. */
export async function setMyCardActive(cardId: string, active: boolean): Promise<boolean> {
  return (await switchMyCard(cardId, active)) === 'ok'
}

/**
 * Switch one card registered to a Space (a team card) on or off, behind the Space owner gate
 * (LIVE-1297). Off works on a live card of that Space and leaves the Space's mark
 * (paused_by_space_at, migration 20270402060200); the mark is written only while the card is on, so
 * pressing off on a revoked card never turns the revoke into a pause. On works only on a card that
 * carries the mark: a card revoked under Counter scanners ("It stops working for good",
 * revokeMemberCard in lib/devices/store.ts) wrote the same columns before, and this switch used to
 * bring it back. It now answers 'revoked'. The database refuses a replaced card
 * (member_cards_replaced_stays_off) and a card switched on past the cap ('cap'). 'ok' only when one
 * of that Space's cards is in the asked state. On a database without the mark column the switch
 * works both ways as it did before, because nothing there can tell a pause from a revoke.
 */
export async function switchSpaceCard(spaceId: string, cardId: string, active: boolean): Promise<CardSwitchOutcome> {
  if (!(await loyaltyOwnerGate(spaceId))) return 'failed'
  const count = (data: unknown): number => (data as unknown[] | null)?.length ?? 0
  try {
    const theirs = () => db().from('member_cards')
    if (active) {
      const on = (marked: boolean) => {
        const q = theirs().update({ active: true, revoked_at: null }).eq('id', cardId).eq('face_space_id', spaceId)
        return (marked ? q.eq('active', false).not('paused_by_space_at', 'is', null) : q).select('id')
      }
      let { data, error } = await on(true)
      const unmarked = columnMissing(error)
      if (unmarked) ({ data, error } = await on(false))
      if (capRefused(error)) return 'cap'
      if (error) return 'failed'
      if (count(data) > 0) return 'ok'
      if (unmarked) return 'failed'
      // Nothing matched. Already on is what they asked for; off without the Space's mark is a revoke.
      const { data: held } = await theirs().select('id, active').eq('id', cardId).eq('face_space_id', spaceId).maybeSingle()
      return !held ? 'failed' : held.active ? 'ok' : 'revoked'
    }
    const now = new Date().toISOString()
    const off = (mark: boolean) => {
      const q = theirs()
        .update(mark ? { active: false, revoked_at: now, paused_by_space_at: now } : { active: false, revoked_at: now })
        .eq('id', cardId)
        .eq('face_space_id', spaceId)
      return (mark ? q.eq('active', true) : q).select('id')
    }
    let { data, error } = await off(true)
    if (columnMissing(error)) {
      ;({ data, error } = await off(false))
      return !error && count(data) > 0 ? 'ok' : 'failed'
    }
    if (error) return 'failed'
    if (count(data) > 0) return 'ok'
    // No live card of that Space matched. Already off (a second press, or a revoked card) is what they asked for.
    const { data: held } = await theirs().select('id').eq('id', cardId).eq('face_space_id', spaceId).eq('active', false).maybeSingle()
    return held ? 'ok' : 'failed'
  } catch {
    return 'failed'
  }
}

/** switchSpaceCard as a yes or no. */
export async function setSpaceCardActive(spaceId: string, cardId: string, active: boolean): Promise<boolean> {
  return (await switchSpaceCard(spaceId, cardId, active)) === 'ok'
}

// ── The tap ──────────────────────────────────────────────────────────────────────────────────────

/** A card resolved for a phone tap. */
export interface TappedCard {
  cardId: string
  cardNumber: number | null
  holderProfileId: string
  owner: CardOwner
  face: CardFace
}

/**
 * The card a /c/<token> tap names, with its owner and face. Null when the token is malformed, the
 * card is unknown or revoked, or the owner is gone. A card registered to a Space reads the Space's
 * face; every other card reads its holder's.
 */
export async function resolveTappedCard(rawToken: string): Promise<TappedCard | null> {
  const token = normalizeCardToken(rawToken)
  if (!token) return null
  try {
    const { data: card } = await db()
      .from('member_cards')
      .select('id, profile_id, face_space_id, card_number, active')
      .eq('token_hash', sha256Hex(token))
      .maybeSingle()
    if (!card || !card.active) return null
    if (card.face_space_id) {
      const { data: space } = await db().from('spaces').select('id, slug').eq('id', card.face_space_id).maybeSingle()
      if (!space?.slug) return null
      return {
        cardId: card.id,
        cardNumber: card.card_number ?? null,
        holderProfileId: card.profile_id,
        owner: { kind: 'space', spaceId: space.id, slug: space.slug },
        face: await readSpaceFace(space.id),
      }
    }
    const { data: profile } = await db().from('profiles').select('id, handle').eq('id', card.profile_id).maybeSingle()
    if (!profile?.handle) return null
    return {
      cardId: card.id,
      cardNumber: card.card_number ?? null,
      holderProfileId: card.profile_id,
      owner: { kind: 'member', profileId: profile.id, handle: profile.handle },
      face: await readMemberFace(profile.id),
    }
  } catch {
    return null
  }
}

type CardTapKind = 'open' | 'save' | 'swap'

/** Count one tap or face action for the owner's numbers. Best-effort: a failure never blocks a tap. */
export async function logCardTap(card: Pick<TappedCard, 'cardId' | 'owner'>, kind: CardTapKind, tapperProfileId: string | null): Promise<void> {
  try {
    await db()
      .from('card_taps')
      .insert({
        card_id: card.cardId,
        owner_profile_id: card.owner.kind === 'member' ? card.owner.profileId : null,
        owner_space_id: card.owner.kind === 'space' ? card.owner.spaceId : null,
        kind,
        tapper_profile_id: tapperProfileId,
      })
  } catch {
    /* best-effort */
  }
}

/** The owner's three numbers. */
export interface CardStats {
  taps: number
  saves: number
  swaps: number
}

async function countTaps(column: 'owner_profile_id' | 'owner_space_id', id: string, kind: CardTapKind): Promise<number> {
  const { count } = await db().from('card_taps').select('id', { count: 'exact', head: true }).eq(column, id).eq('kind', kind)
  return count ?? 0
}

/** A member's numbers (their own read) or a Space's (behind the owner gate). FAIL-SAFE to zeros. */
export async function readCardStats(owner: { kind: 'member'; profileId: string } | { kind: 'space'; spaceId: string }): Promise<CardStats> {
  const zero = { taps: 0, saves: 0, swaps: 0 }
  try {
    if (owner.kind === 'space' && !(await loyaltyOwnerGate(owner.spaceId))) return zero
    const column = owner.kind === 'member' ? 'owner_profile_id' : 'owner_space_id'
    const id = owner.kind === 'member' ? owner.profileId : owner.spaceId
    const [taps, saves, swaps] = await Promise.all([countTaps(column, id, 'open'), countTaps(column, id, 'save'), countTaps(column, id, 'swap')])
    return { taps, saves, swaps }
  } catch {
    return zero
  }
}
