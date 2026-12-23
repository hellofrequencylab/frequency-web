'use server'

// COUNTER SCANNER owner actions (LIVE-1125, docs/LOYALTY.md "Counter scanners"). Every write runs
// behind scannerOwnerGate(spaceId, 'write') inside ./store.ts (canEditProfile and the per-Space
// check-in function), including switching back on a card its holder switched off. The device secret is returned ONCE, by registerScanner, and never again.
// The last three are the USB console's card flow (cyberunicorn-console.tsx, in the admin menu): mint a
// member card (Frequency-wide, Crew only) or a Space card (LIVE-1282), then bind the chip the
// CyberUnicorn wrote, or discard the mint if the write never landed. Those run behind consoleStaffGate
// (platform staff) instead, and binding closes the badge requests the card answers.

import { revalidatePath } from 'next/cache'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { getSpaceById } from '@/lib/spaces/store'
import { SITE_URL } from '@/lib/site'
import { closeBadgeRequestForCard } from './badges'
import { CARD_OVERRIDE_PREFIX } from './card-override'
import { cardEdition, formatCardNumber } from '@/lib/member-cards/face'
import { hashUid, normalizeCardToken, normalizeHandle, normalizeUid, sha256Hex } from './credentials'
import {
  type ConsoleCardKind,
  SCANNER_LIMITS,
  abandonConsoleCard,
  bindConsoleCard,
  consoleCardHoldsLink,
  consoleStaffRefusal,
  describeScannerForConsole,
  discardConsoleCard,
  issueCardFromConsole,
  listUnfinishedConsoleCards,
  registerScannerDevice,
  registerScannerFromConsole,
  resumeConsoleCard,
  revokeScannerFromConsole,
  revokeMemberCard,
  revokeScannerDevice,
  scannerDevicesEnabled,
  switchMemberCardBackOn,
} from './store'

/** "No. 0042 · Founders edition", the line staff print or write on the card. */
function printedCardLine(cardNumber: number): string {
  return `${formatCardNumber(cardNumber) ?? 'No number'} · ${cardEdition(cardNumber) === 'founders' ? 'Founders' : 'Crew'} edition`
}

/** The stored form of the link a console says it wrote: sha256 of the token after `/c/`. `undefined`
 *  when the console sent no link (nothing to check), null when what it sent cannot be a card link. */
function writtenLinkHash(rawUrl: unknown): string | null | undefined {
  if (rawUrl === undefined || rawUrl === null) return undefined
  if (typeof rawUrl !== 'string' || !rawUrl.startsWith(`${SITE_URL}/c/`)) return null
  const token = normalizeCardToken(rawUrl.slice(`${SITE_URL}/c/`.length))
  return token ? sha256Hex(token) : null
}

const TAKEN_OVER =
  'This card was taken over from another console after this one started, so the card just written holds a link that no longer works. Write it again from the console that took it over, or abandon it there.'

async function refresh(spaceId: string) {
  const space = await getSpaceById(spaceId)
  if (space) revalidatePath(`/spaces/${space.slug}/settings`)
}

/** Register a counter scanner. Returns the id, the one-time secret and the header value to paste. */
export async function registerScanner(
  spaceId: string,
  rawLabel: unknown,
): Promise<ActionResult<{ deviceId: string; secret: string; header: string }>> {
  const label = typeof rawLabel === 'string' ? rawLabel.trim() : ''
  if (!label) return fail('Name the scanner, like "Front counter".')
  if (label.length > SCANNER_LIMITS.labelMax) return fail(`Keep the name under ${SCANNER_LIMITS.labelMax} characters.`)
  const out = await registerScannerDevice(spaceId, label)
  if (out === 'limit') return fail(`A Space can run ${SCANNER_LIMITS.devicesPerSpace} scanners. Revoke one first.`)
  if (!out) return fail('Could not add that scanner.')
  await refresh(spaceId)
  return ok({ deviceId: out.id, secret: out.secret, header: `${out.id}.${out.secret}` })
}

export async function revokeScanner(spaceId: string, deviceId: string): Promise<ActionResult> {
  if (typeof deviceId !== 'string' || !(await revokeScannerDevice(spaceId, deviceId))) return fail('Could not revoke that scanner.')
  await refresh(spaceId)
  return ok()
}

export async function revokeCard(spaceId: string, cardId: string): Promise<ActionResult> {
  if (typeof cardId !== 'string' || !(await revokeMemberCard(spaceId, cardId))) return fail('Could not revoke that card.')
  await refresh(spaceId)
  return ok()
}

const CARD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const SWITCH_ON_REFUSAL = {
  forbidden: 'Only this Space’s team can switch its cards back on. If your role here changed, ask the Space owner.',
  not_found: 'That card is not one of this Space’s cards. Reload the page and try again.',
  replaced: 'A new card took this one’s place, so it stays off.',
  revoked: 'This card was revoked, so it stays off. The member can ask for a new one on your Space’s page.',
  cap: `This member already has ${SCANNER_LIMITS.cardsPerMember} live cards here. Revoke one first.`,
  failed: 'Could not switch that card back on. Try again.',
} as const

/** Switch back on a card its holder switched off. The Space's own team only; the gate, the rules and
 *  the record of who did it are in switchMemberCardBackOn. Safe to press twice. */
export async function switchCardBackOn(spaceId: string, cardId: string): Promise<ActionResult> {
  if (typeof spaceId !== 'string' || !spaceId || typeof cardId !== 'string' || !CARD_ID.test(cardId)) return fail(SWITCH_ON_REFUSAL.not_found)
  const out = await switchMemberCardBackOn(spaceId, cardId.toLowerCase())
  if (out !== 'ok') return fail(SWITCH_ON_REFUSAL[out])
  await refresh(spaceId)
  return ok()
}

/** Mint a card for the console to write: a Frequency-wide member card (`kind` 'member', the default), or
 *  a Space card registered to `spaceId` ('space'). Returns the URL the CyberUnicorn writes, the scope to
 *  hand back to finish/cancel (null for a member card), and the number to print on the card. */
export async function startConsoleCard(
  rawKind: unknown,
  spaceId: string | null,
  rawHandle: unknown,
  rawOverride: unknown = false,
): Promise<ActionResult<{ cardId: string; spaceId: string | null; url: string; memberName: string; cardNumber: number; printed: string; overridden: string[] }>> {
  if (!scannerDevicesEnabled()) return fail('Counter scanners are not open yet.')
  const kind: ConsoleCardKind = rawKind === 'space' ? 'space' : 'member'
  const handle = normalizeHandle(rawHandle)
  if (!handle) return fail('Type the member’s handle, like @maya.')
  const scope = kind === 'space' && typeof spaceId === 'string' ? spaceId : null
  if (kind === 'space' && !scope) return fail('Choose the Space this card opens first.')
  const out = await issueCardFromConsole(kind, scope, handle, rawOverride === true)
  if (!out.ok) {
    if (out.reason === 'unknown_member') return fail(`No member has the handle @${handle}.`)
    if (out.reason === 'not_crew') return fail(`${CARD_OVERRIDE_PREFIX}@${handle} is not on Crew yet. Member cards come with Crew.`)
    if (out.reason === 'not_space_staff') return fail(`${CARD_OVERRIDE_PREFIX}@${handle} is not on this Space’s team. A Space card goes to someone who works there.`)
    if (out.reason === 'no_space') return fail('Choose the Space this card opens first.')
    if (out.reason === 'too_many_cards') {
      return fail(
        kind === 'space'
          ? `@${handle} already has ${SCANNER_LIMITS.cardsPerMember} cards for this Space. Revoke one first.`
          : `@${handle} already has ${SCANNER_LIMITS.cardsPerMember} member cards. Pause or revoke one first.`,
      )
    }
    if (out.reason === 'unfinished') {
      return fail(`You started ${kind === 'space' ? 'this Space card' : 'a member card'} for @${handle} and it was never finished. Finish it or abandon it under Unfinished cards first.`)
    }
    if (out.reason === 'forbidden') return fail(await consoleStaffRefusal('write cards'))
    return fail('Could not make that card. Try again.')
  }
  return ok({
    cardId: out.cardId,
    spaceId: out.spaceId,
    url: `${SITE_URL}/c/${out.token}`,
    memberName: out.displayName,
    cardNumber: out.cardNumber,
    printed: printedCardLine(out.cardNumber),
    overridden: out.overridden,
  })
}

/** The card is written: bind the chip's UID to it so a copied card is refused. `spaceId` is the scope
 *  startConsoleCard returned (null for a member card). */
export async function finishConsoleCard(spaceId: string | null, cardId: string, rawUid: unknown, rawUrl?: unknown): Promise<ActionResult> {
  const uid = normalizeUid(rawUid)
  if (typeof cardId !== 'string' || !uid) return fail('The card was written but its chip ID did not come back.')
  // The link this console wrote, so a console whose card was taken over elsewhere locks nothing.
  const link = writtenLinkHash(rawUrl)
  if (link === null) return fail('The card was written but could not be locked to its chip.')
  if (!(await bindConsoleCard(spaceId, cardId, hashUid(uid), link ?? null))) {
    if (link && !(await consoleCardHoldsLink(cardId, link))) return fail(TAKEN_OVER)
    return fail('The card was written but could not be locked to its chip.')
  }
  await closeBadgeRequestForCard(cardId)
  if (spaceId) await refresh(spaceId)
  revalidatePath('/admin/cyberunicorn')
  return ok()
}

/** The write never landed: drop the card that was minted for it. */
export async function cancelConsoleCard(spaceId: string | null, cardId: string, rawUrl?: unknown): Promise<ActionResult> {
  const link = writtenLinkHash(rawUrl)
  if (typeof cardId !== 'string' || link === null || !(await discardConsoleCard(spaceId, cardId, link ?? null))) return fail('Could not clear that card.')
  return ok()
}

// ── A card that was started and not finished (a reload, a second tab). The link is shown once and
// only its hash is stored, so the staffer who started the card either finishes it with a NEW link on
// the same card row, or abandons it. Staff only, and only their own card (lib/devices/store.ts).

export interface UnfinishedCardRow {
  cardId: string
  spaceId: string | null
  spaceName: string | null
  memberName: string
  memberHandle: string | null
  printed: string
  startedAt: string
}

/** The signed-in staffer's own unfinished console cards. Empty for anyone else. */
export async function unfinishedConsoleCards(): Promise<ActionResult<{ cards: UnfinishedCardRow[] }>> {
  if (!scannerDevicesEnabled()) return ok({ cards: [] })
  const rows = await listUnfinishedConsoleCards()
  return ok({
    cards: rows.map((r) => ({
      cardId: r.cardId,
      spaceId: r.spaceId,
      spaceName: r.spaceName,
      memberName: r.memberName,
      memberHandle: r.memberHandle,
      printed: r.cardNumber ? printedCardLine(r.cardNumber) : 'No number',
      startedAt: r.startedAt,
    })),
  })
}

/** Finish an unfinished card: the same card row, a new link to write. Answers what startConsoleCard
 *  answers, so the console carries on from "tap the card". The link from before stops working. */
export async function resumeUnfinishedCard(
  spaceId: string | null,
  cardId: unknown,
): Promise<ActionResult<{ cardId: string; spaceId: string | null; url: string; memberName: string; cardNumber: number | null; printed: string; overridden: string[] }>> {
  if (!scannerDevicesEnabled()) return fail('Counter scanners are not open yet.')
  if (typeof cardId !== 'string' || !cardId) return fail('Choose the unfinished card first.')
  const out = await resumeConsoleCard(typeof spaceId === 'string' && spaceId ? spaceId : null, cardId)
  if (!out.ok) {
    if (out.reason === 'forbidden') return fail(await consoleStaffRefusal('write cards'))
    if (out.reason === 'gone') return fail('That card is no longer unfinished. It was finished, abandoned or switched off, maybe from another tab.')
    return fail('Could not pick that card up again. Try again.')
  }
  return ok({
    cardId: out.cardId,
    spaceId: out.spaceId,
    url: `${SITE_URL}/c/${out.token}`,
    memberName: out.displayName,
    cardNumber: out.cardNumber,
    printed: out.cardNumber ? printedCardLine(out.cardNumber) : 'No number',
    overridden: [],
  })
}

/** Abandon an unfinished card: it is deleted, and a card written with its link stops working. Already
 *  gone (a second press, another tab) is what was asked for. */
export async function abandonUnfinishedCard(spaceId: string | null, cardId: unknown): Promise<ActionResult> {
  if (typeof cardId !== 'string' || !cardId) return fail('Choose the unfinished card first.')
  const out = await abandonConsoleCard(typeof spaceId === 'string' && spaceId ? spaceId : null, cardId)
  if (out === 'forbidden') return fail(await consoleStaffRefusal('write cards'))
  if (out === 'failed') return fail('Could not abandon that card. Try again.')
  revalidatePath('/admin/cyberunicorn')
  return ok()
}

// ── Board setup over USB (build plan phase 3): the console makes the plugged-in board a Space's
// counter scanner and hands it the id and secret with `frequency.provision`. Staff only.

/** Register a scanner for the Space and return what the board needs. The secret goes straight to the
 *  board over USB and is never shown on screen. */
export async function provisionConsoleScanner(
  spaceId: string,
  rawLabel: unknown,
): Promise<ActionResult<{ deviceId: string; secret: string; base: string }>> {
  if (!scannerDevicesEnabled()) return fail('Counter scanners are not open yet.')
  const label = (typeof rawLabel === 'string' ? rawLabel.trim() : '').slice(0, SCANNER_LIMITS.labelMax) || 'CyberUnicorn'
  const out = await registerScannerFromConsole(spaceId, label)
  if (out === 'forbidden') return fail(await consoleStaffRefusal('set up a scanner here'))
  if (out === 'limit') return fail(`That Space already runs ${SCANNER_LIMITS.devicesPerSpace} scanners. Revoke one first.`)
  if (!out) return fail('Could not set up that scanner. Try again.')
  await refresh(spaceId)
  return ok({ deviceId: out.id, secret: out.secret, base: new URL(SITE_URL).origin })
}

/** Which Space the board's scanner id belongs to. */
export async function readConsoleScanner(
  deviceId: unknown,
): Promise<ActionResult<{ spaceId: string; spaceName: string; label: string; active: boolean } | null>> {
  if (typeof deviceId !== 'string' || !/^[0-9a-f-]{36}$/i.test(deviceId)) return ok(null)
  return ok(await describeScannerForConsole(deviceId.toLowerCase()))
}

/** The board forgot its setup: revoke the scanner so its id stops working. */
export async function retireConsoleScanner(deviceId: unknown): Promise<ActionResult> {
  if (typeof deviceId !== 'string' || !/^[0-9a-f-]{36}$/i.test(deviceId)) return fail('That is not a scanner id.')
  if (!(await revokeScannerFromConsole(deviceId.toLowerCase()))) return fail('Could not revoke that scanner.')
  return ok()
}
