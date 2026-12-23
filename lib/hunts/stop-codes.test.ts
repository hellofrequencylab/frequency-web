import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ hunt: null as { id: string; currentVersionId: string | null } | null, action: '', rows: {} as Record<string, unknown[]>, down: false }))
vi.mock('./store', () => ({ authorizeHuntAction: async (_id: string, _actor: unknown, action: string) => { mocks.action = action; return mocks.hunt } }))
vi.mock('./commerce-store', () => ({
  db: () => ({
    from: (table: string) => {
      const answer = Promise.resolve(mocks.down ? { data: null, error: { message: 'down' } } : { data: mocks.rows[table] ?? [], error: null })
      const query = { select: () => query, eq: () => query, is: () => query, then: answer.then.bind(answer) }
      return query
    },
  }),
}))

import { loadStopCodes } from './stop-codes'

const load = () => loadStopCodes('hunt-1', { profileId: 'organiser' })

beforeEach(() => {
  mocks.hunt = { id: 'hunt-1', currentVersionId: 'v1' }
  mocks.down = false
  mocks.rows = {
    hunt_mission_placements: [
      { mission_key: 'stop-10', placement_id: 'p10' },
      { mission_key: 'stop-2', placement_id: 'p2' },
      { mission_key: 'finale', placement_id: 'pf' },
      { mission_key: 'stop-3', placement_id: 'gone' },
    ],
    hunt_placements: [{ id: 'p2', slug: 'aaa', medium: 'qr' }, { id: 'p10', slug: 'bbb', medium: 'qr' }, { id: 'pf', slug: 'ccc', medium: 'event' }],
    hunt_missions: [{ mission_key: 'stop-2', title: 'The bakery' }, { mission_key: 'stop-10', title: 'The studio door' }],
  }
})

describe('loadStopCodes', () => {
  it('lists each live stop code in walking order, without the finale or a revoked sign', async () => {
    expect(await load()).toEqual([
      { stop: 2, place: 'The bakery', code: 'aaa' },
      { stop: 10, place: 'The studio door', code: 'bbb' },
    ])
    expect(mocks.action).toBe('manage_placement')
  })

  it('gives nothing to someone who may not post signs, or before the Trail is live', async () => {
    mocks.hunt = null
    expect(await load()).toBeNull()
    mocks.hunt = { id: 'hunt-1', currentVersionId: null }
    expect(await load()).toBeNull()
  })

  it('fails loudly rather than printing a short sheet', async () => {
    mocks.down = true
    await expect(load()).rejects.toThrow('down')
  })
})
