import { createHmac } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Device Studio: who the device scan API believes. The real credential rules (./credentials.ts) against
// a MOCKED scanner_devices row. A revoked device, an unknown id and a wrong secret must all read the
// same (null), so the reply never says which part was wrong. No board is involved.

type Row = { id: string; space_id: string; label: string; secret_hash: string; active: boolean }
let rows: Row[] = []
let down = false
const reads: string[] = []

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: (_col: string, id: string) => ({
          maybeSingle: async () => {
            if (down) throw new Error('database down')
            reads.push(`${table}:${id}`)
            return { data: rows.find((r) => r.id === id) ?? null, error: null }
          },
        }),
      }),
    }),
  }),
}))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => null, getRealCallerWebRole: async () => 'none' }))
vi.mock('@/lib/admin/audit', () => ({ logAdminAction: async () => {} }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async () => null }))
vi.mock('@/lib/spaces/membership', () => ({ getSpaceMembership: async () => null }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({}) }))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: () => false }))

const { authenticateDevice, authenticateSignedDevice } = await import('./store')
const { sha256Hex } = await import('./credentials')

const FRONT = '4b3f1c2e-8d7a-4c1b-9e2f-1a2b3c4d5e6f' // Sample Studio's front counter
const OTHER = '5c4a2d3f-9e8b-4d2c-8f3a-2b3c4d5e6f70' // a scanner at a second Space
const SECRET = 'A'.repeat(43)
const OTHER_SECRET = 'B'.repeat(43)
const BODY = '{"card_token":"abcdefghijklmnopqrstuv","uid":"04A1B2C3","scanned_at":1792526400,"nonce":"9f86d081"}'
/** What the board computes: HMAC-SHA256 over `scan:v1:<id>:<body>`, keyed on the raw sha256 of its secret. */
const sign = (id: string, secret: string, body: string) =>
  'v1=' + createHmac('sha256', Buffer.from(sha256Hex(secret), 'hex')).update(`scan:v1:${id}:${body}`).digest('hex')

beforeEach(() => {
  down = false
  reads.length = 0
  rows = [
    { id: FRONT, space_id: 'sample-studio', label: 'Front counter', secret_hash: sha256Hex(SECRET), active: true },
    { id: OTHER, space_id: 'second-studio', label: 'Bar', secret_hash: sha256Hex(OTHER_SECRET), active: true },
  ]
})

describe('a device with its secret (Wi-Fi)', () => {
  it('is admitted as itself, pinned to its own Space', async () => {
    expect(await authenticateDevice(`${FRONT}.${SECRET}`)).toEqual({ id: FRONT, spaceId: 'sample-studio', label: 'Front counter' })
  })

  it('is refused once revoked, with the right secret', async () => {
    rows[0]!.active = false
    expect(await authenticateDevice(`${FRONT}.${SECRET}`)).toBeNull()
  })

  it('is refused for an unknown id, a wrong secret, and another device’s secret', async () => {
    expect(await authenticateDevice(`00000000-0000-4000-8000-000000000000.${SECRET}`)).toBeNull()
    expect(await authenticateDevice(`${FRONT}.${'C'.repeat(43)}`)).toBeNull()
    // A real scanner at one Space cannot speak for a scanner at another.
    expect(await authenticateDevice(`${FRONT}.${OTHER_SECRET}`)).toBeNull()
    expect(await authenticateDevice(`${OTHER}.${SECRET}`)).toBeNull()
  })

  it('is refused for a missing or malformed header without a database read', async () => {
    for (const bad of [null, '', FRONT, `${FRONT}.`, `.${SECRET}`, `not-a-uuid.${SECRET}`]) expect(await authenticateDevice(bad)).toBeNull()
    expect(reads).toEqual([])
  })

  it('is refused, not admitted, when the database cannot be read', async () => {
    down = true
    expect(await authenticateDevice(`${FRONT}.${SECRET}`)).toBeNull()
  })
})

describe('a scan relayed through the cable (signed)', () => {
  it('is admitted for the exact bytes the board signed', async () => {
    expect(await authenticateSignedDevice(FRONT, sign(FRONT, SECRET, BODY), BODY)).toEqual({ id: FRONT, spaceId: 'sample-studio', label: 'Front counter' })
    // The id is matched without regard to case or stray spaces.
    expect(await authenticateSignedDevice(` ${FRONT.toUpperCase()} `, sign(FRONT, SECRET, BODY), BODY)).not.toBeNull()
  })

  it('is refused once the device is revoked, even with a signature made before the revocation', async () => {
    const signedEarlier = sign(FRONT, SECRET, BODY)
    rows[0]!.active = false
    expect(await authenticateSignedDevice(FRONT, signedEarlier, BODY)).toBeNull()
  })

  it('is refused for an unknown device, a changed body, and a signature lifted from another device', async () => {
    expect(await authenticateSignedDevice('00000000-0000-4000-8000-000000000000', sign(FRONT, SECRET, BODY), BODY)).toBeNull()
    expect(await authenticateSignedDevice(FRONT, sign(FRONT, SECRET, BODY), BODY.replace('abcdefghijklmnopqrstuv', 'zzzzzzzzzzzzzzzzzzzzzz'))).toBeNull()
    expect(await authenticateSignedDevice(FRONT, sign(FRONT, SECRET, BODY), BODY.replace('9f86d081', '9f86d082'))).toBeNull()
    expect(await authenticateSignedDevice(OTHER, sign(FRONT, SECRET, BODY), BODY)).toBeNull()
    expect(await authenticateSignedDevice(FRONT, sign(OTHER, OTHER_SECRET, BODY), BODY)).toBeNull()
  })

  it('is refused for a missing id or signature without a database read', async () => {
    expect(await authenticateSignedDevice(null, sign(FRONT, SECRET, BODY), BODY)).toBeNull()
    expect(await authenticateSignedDevice('not-a-uuid', sign(FRONT, SECRET, BODY), BODY)).toBeNull()
    expect(reads).toEqual([])
    expect(await authenticateSignedDevice(FRONT, null, BODY)).toBeNull()
  })

  it('a captured request is still authentic when sent again: only the nonce in the route stops it', async () => {
    // Stated here so nobody reads the signature as replay protection. The route refuses the second
    // send with 409 replayed (app/api/v1/devices/scan/route.test.ts) while the nonce store is configured.
    const sig = sign(FRONT, SECRET, BODY)
    expect(await authenticateSignedDevice(FRONT, sig, BODY)).not.toBeNull()
    expect(await authenticateSignedDevice(FRONT, sig, BODY)).not.toBeNull()
  })
})
