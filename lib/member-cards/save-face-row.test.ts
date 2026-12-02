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
