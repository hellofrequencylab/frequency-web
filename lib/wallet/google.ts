// Google Wallet "Add to Wallet" pass for a member's profile code (ADR-108).
// Dependency-free: we sign the Save-to-Wallet JWT (RS256) with node:crypto, so no
// new package. The pass is a Generic card carrying the member's connect QR.
//
// CONFIG-GATED. Inert until these env vars are set (so it ships safely dark):
//   GOOGLE_WALLET_ISSUER_ID      — numeric issuer id from the Google Wallet console
//   GOOGLE_WALLET_SA_EMAIL       — service-account client_email
//   GOOGLE_WALLET_SA_PRIVATE_KEY — service-account private key (PEM; \n-escaped ok)
// When any is missing, isGoogleWalletConfigured() is false and callers render/return
// nothing. NOTE: end-to-end signing can't be verified without real credentials.

import { createSign } from 'node:crypto'
import { palette } from '@/lib/theme/palette'

interface PassMember {
  /** Stable per-member suffix for the wallet object id. */
  profileId: string
  handle: string
  displayName: string
  /** Absolute connect URL the pass QR encodes. */
  url: string
}

export function isGoogleWalletConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_WALLET_ISSUER_ID &&
      process.env.GOOGLE_WALLET_SA_EMAIL &&
      process.env.GOOGLE_WALLET_SA_PRIVATE_KEY,
  )
}

/** Build the https://pay.google.com/gp/v/save/<jwt> link, or null if unconfigured. */
export function buildGoogleWalletSaveUrl(member: PassMember): string | null {
  const issuerId = process.env.GOOGLE_WALLET_ISSUER_ID
  const saEmail = process.env.GOOGLE_WALLET_SA_EMAIL
  const rawKey = process.env.GOOGLE_WALLET_SA_PRIVATE_KEY
  if (!issuerId || !saEmail || !rawKey) return null
  const privateKey = rawKey.replace(/\\n/g, '\n')

  const classId = `${issuerId}.frequency_connect`
  // Object id must be unique + stable per member; ids are [a-zA-Z0-9._-] only.
  const objectId = `${issuerId}.connect_${member.profileId.replace(/[^a-zA-Z0-9_-]/g, '')}`

  const genericClass = { id: classId }
  const genericObject = {
    id: objectId,
    classId,
    state: 'ACTIVE',
    cardTitle: { defaultValue: { language: 'en', value: 'Frequency' } },
    header: { defaultValue: { language: 'en', value: member.displayName || `@${member.handle}` } },
    subheader: { defaultValue: { language: 'en', value: `@${member.handle}` } },
    hexBackgroundColor: palette.walletBackground,
    barcode: { type: 'QR_CODE', value: member.url, alternateText: `@${member.handle}` },
  }

  const claims = {
    iss: saEmail,
    aud: 'google',
    typ: 'savetowallet',
    iat: Math.floor(Date.now() / 1000),
    payload: { genericClasses: [genericClass], genericObjects: [genericObject] },
  }

  const jwt = signRs256(claims, privateKey)
  return `https://pay.google.com/gp/v/save/${jwt}`
}

/** One seat's ticket, as the Google Wallet pass shows it (LIVE-4172). */
interface PassTicket {
  /** The seat kind letter + row id: stable, so re-saving the same ticket updates one pass. */
  seatKey: string
  eventId: string
  eventTitle: string
  /** Real instants (eventInstant), so the pass shows the right local time. */
  startsAt: Date | null
  endsAt: Date | null
  holderName: string
  /** The ticket page URL the pass QR encodes: the same code the host scans at the door. */
  url: string
}

/** Wallet ids are [a-zA-Z0-9._-] only. */
const walletId = (raw: string) => raw.replace(/[^a-zA-Z0-9_-]/g, '')

/**
 * The Save to Google Wallet link for an event ticket (LIVE-4172), or null while Wallet is not set up.
 * An EventTicket pass: one class per event (its name and time), one object per seat (the holder and
 * the QR). The QR is the ticket pass URL (lib/events/ticket-pass.ts), so the door scanner reads a pass
 * shown from Wallet exactly as it reads the ticket page. No venue is put on the pass: a hidden-address
 * event (ADR-825) would otherwise leak it into a card the holder can forward.
 */
export function buildGoogleTicketSaveUrl(ticket: PassTicket): string | null {
  const issuerId = process.env.GOOGLE_WALLET_ISSUER_ID
  const saEmail = process.env.GOOGLE_WALLET_SA_EMAIL
  const rawKey = process.env.GOOGLE_WALLET_SA_PRIVATE_KEY
  if (!issuerId || !saEmail || !rawKey) return null
  const privateKey = rawKey.replace(/\\n/g, '\n')

  const classId = `${issuerId}.event_${walletId(ticket.eventId)}`
  const dateTime =
    ticket.startsAt && !Number.isNaN(ticket.startsAt.getTime())
      ? {
          start: ticket.startsAt.toISOString(),
          ...(ticket.endsAt && !Number.isNaN(ticket.endsAt.getTime()) ? { end: ticket.endsAt.toISOString() } : {}),
        }
      : undefined
  const eventTicketClass = {
    id: classId,
    issuerName: 'Frequency',
    reviewStatus: 'UNDER_REVIEW',
    eventName: { defaultValue: { language: 'en', value: ticket.eventTitle } },
    ...(dateTime ? { dateTime } : {}),
    hexBackgroundColor: palette.walletBackground,
  }
  const eventTicketObject = {
    id: `${issuerId}.seat_${walletId(ticket.seatKey)}`,
    classId,
    state: 'ACTIVE',
    ticketHolderName: ticket.holderName,
    hexBackgroundColor: palette.walletBackground,
    barcode: { type: 'QR_CODE', value: ticket.url, alternateText: ticket.holderName },
  }

  const claims = {
    iss: saEmail,
    aud: 'google',
    typ: 'savetowallet',
    iat: Math.floor(Date.now() / 1000),
    payload: { eventTicketClasses: [eventTicketClass], eventTicketObjects: [eventTicketObject] },
  }
  return `https://pay.google.com/gp/v/save/${signRs256(claims, privateKey)}`
}

function b64url(input: string): string {
  return Buffer.from(input).toString('base64url')
}

function signRs256(claims: object, privateKey: string): string {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const body = b64url(JSON.stringify(claims))
  const signingInput = `${header}.${body}`
  const signature = createSign('RSA-SHA256').update(signingInput).end().sign(privateKey).toString('base64url')
  return `${signingInput}.${signature}`
}
