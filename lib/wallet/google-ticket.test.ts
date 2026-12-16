import { describe, it, expect, vi, afterEach } from 'vitest'
import { generateKeyPairSync, createVerify } from 'node:crypto'
import { buildGoogleTicketSaveUrl } from './google'

const ticket = {
  seatKey: 'r3f2b8c1e9a4d4c7e8b1a2d5e6f708192',
  eventId: '11111111-2222-3333-4444-555555555555',
  eventTitle: 'Full Moon Sound Bath',
  startsAt: new Date('2026-12-20T03:00:00Z'),
  endsAt: new Date('2026-12-20T05:00:00Z'),
  holderName: 'Dana',
  url: 'https://frequencylocal.com/events/full-moon/ticket/r3f2b.sig',
}

afterEach(() => vi.unstubAllEnvs())

describe('buildGoogleTicketSaveUrl', () => {
  it('is null until Google Wallet is set up', () => {
    vi.stubEnv('GOOGLE_WALLET_ISSUER_ID', '')
    expect(buildGoogleTicketSaveUrl(ticket)).toBeNull()
  })

  it('signs an EventTicket pass whose QR is the ticket URL and names no venue', () => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    vi.stubEnv('GOOGLE_WALLET_ISSUER_ID', '3388000000012345678')
    vi.stubEnv('GOOGLE_WALLET_SA_EMAIL', 'wallet@example.iam.gserviceaccount.com')
    vi.stubEnv('GOOGLE_WALLET_SA_PRIVATE_KEY', privateKey.export({ type: 'pkcs8', format: 'pem' }).toString().replace(/\n/g, '\\n'))
    const url = buildGoogleTicketSaveUrl(ticket)!
    expect(url.startsWith('https://pay.google.com/gp/v/save/')).toBe(true)
    const [h, b, sig] = url.split('/').pop()!.split('.')
    expect(createVerify('RSA-SHA256').update(`${h}.${b}`).verify(publicKey, Buffer.from(sig, 'base64url'))).toBe(true)
    const claims = JSON.parse(Buffer.from(b, 'base64url').toString())
    const cls = claims.payload.eventTicketClasses[0]
    const obj = claims.payload.eventTicketObjects[0]
    expect(cls.id).toBe('3388000000012345678.event_11111111-2222-3333-4444-555555555555')
    expect(cls.eventName.defaultValue.value).toBe('Full Moon Sound Bath')
    expect(cls.dateTime.start).toBe('2026-12-20T03:00:00.000Z')
    expect(cls.venue).toBeUndefined()
    expect(obj.id).toBe('3388000000012345678.seat_r3f2b8c1e9a4d4c7e8b1a2d5e6f708192')
    expect(obj.barcode).toEqual({ type: 'QR_CODE', value: ticket.url, alternateText: 'Dana' })
  })
})
