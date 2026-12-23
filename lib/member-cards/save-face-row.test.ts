import { describe, expect, it, vi } from 'vitest'
import { saveFaceRow } from './save-face-row'

// LIVE-2727: card_faces' owner indexes are partial, so a bare ON CONFLICT upsert failed every save.
function table(existing: { id: string } | null, writeError: { message: string } | null = null) {
  const insert = vi.fn(async () => ({ error: writeError }))
  const updateEq = vi.fn(async () => ({ error: writeError }))
  const update = vi.fn(() => ({ eq: updateEq }))
  const t = {
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: existing, error: null }) }) }),
    update,
    insert,
  }
  return { t: () => t, insert, update, updateEq }
}

describe('saveFaceRow', () => {
  it('inserts the first face for a Space, with its owner column', async () => {
    const { t, insert, update } = table(null)
    expect(await saveFaceRow(t, 'space_id', 's1', { mode: 'link', link_url: 'https://x.co/' })).toBe(true)
    expect(insert).toHaveBeenCalledWith({ mode: 'link', link_url: 'https://x.co/', space_id: 's1' })
    expect(update).not.toHaveBeenCalled()
  })
  it('updates the existing row by id', async () => {
    const { t, insert, update, updateEq } = table({ id: 'f1' })
    expect(await saveFaceRow(t, 'profile_id', 'p1', { mode: 'card' })).toBe(true)
    expect(update).toHaveBeenCalledWith({ mode: 'card' })
    expect(updateEq).toHaveBeenCalledWith('id', 'f1')
    expect(insert).not.toHaveBeenCalled()
  })
  it('reports a failed write', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { t } = table(null, { message: 'boom' })
    expect(await saveFaceRow(t, 'space_id', 's1', {})).toBe(false)
  })
})

// Membership Card's report (2026-12-21): two first saves for one owner both read "no row yet" and both
// insert. The owner index lets one in and refuses the other with 23505, and that save was reported as
// failed although the owner's row now exists. The real index and two real clients are in
// test/local-db/device_card_cap.py; this is the code's half.
describe('saveFaceRow when another first save lands in between', () => {
  /** One owner's row as the database would hold it, behind the unique owner index. */
  function racedTable() {
    const stored: Record<string, unknown>[] = []
    const t = {
      // Both savers looked before either wrote.
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      update: (row: Record<string, unknown>) => ({
        eq: async (col: string, v: string) => {
          const hit = stored.find((r) => r[col] === v)
          if (hit) Object.assign(hit, row)
          return { error: null }
        },
      }),
      insert: async (row: Record<string, unknown>) => {
        if (stored.length) return { error: { code: '23505', message: 'duplicate key value violates unique constraint "card_faces_space_idx"' } }
        stored.push({ ...row })
        return { error: null }
      },
    }
    return { t: () => t, stored }
  }

  it('saves both, and the later one is what the row holds', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { t, stored } = racedTable()
    const [a, b] = await Promise.all([
      saveFaceRow(t, 'space_id', 's1', { mode: 'link', link_url: 'https://a.example.test/' }),
      saveFaceRow(t, 'space_id', 's1', { mode: 'link', link_url: 'https://b.example.test/' }),
    ])
    expect([a, b]).toEqual([true, true])
    expect(stored).toEqual([{ mode: 'link', link_url: 'https://b.example.test/', space_id: 's1' }])
  })

  it('still reports any other insert error as a failed save', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { t } = racedTable()
    const broken = () => ({ ...t(), insert: async () => ({ error: { code: '23514', message: 'card_faces_link_needs_url' } }) })
    expect(await saveFaceRow(broken, 'space_id', 's1', { mode: 'link' })).toBe(false)
  })
})
