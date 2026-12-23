import { describe, expect, it } from 'vitest'
import { canonicalContent, parseTrailDraft, publishChecklist } from './draft'
import { rewardRows, rewardsDraftField, stockFrom } from './reward-draft'

describe('a trail reward the author promises', () => {
  it('leaves a trail with no reward exactly as it was', () => {
    expect(rewardsDraftField(undefined)).toEqual({})
    expect(rewardsDraftField([])).toEqual({})
    expect('rewards' in parseTrailDraft({ title: 'Loop' })).toBe(false)
    expect(canonicalContent(parseTrailDraft({ title: 'Loop' }))).not.toContain('rewards')
  })

  it('keeps at most three, and reads an odd count as no limit', () => {
    expect(rewardsDraftField([{ title: 'Tea', stock: 5 }, { title: 'Pin', stock: -1 }, { title: 'Hat', stock: 1.5 }, { title: 'Extra' }]).rewards).toEqual([
      { title: 'Tea', stock: 5 }, { title: 'Pin', stock: null }, { title: 'Hat', stock: null },
    ])
    expect(['12', '', '0', 'ten', '2.5'].map(stockFrom)).toEqual([12, null, null, null, null])
  })

  it('publishes each one for finishing, one to a player', () => {
    expect(rewardRows([{ title: ' A free tea ', stock: 5 }])).toEqual([
      expect.objectContaining({ reward_key: 'reward-1', title: 'A free tea', eligibility: { run_state: 'completed' }, stock: 5, per_player_limit: 1 }),
    ])
    expect(rewardRows(undefined)).toEqual([])
  })

  it('holds the publish until a reward has a name, and counts a change as new content', () => {
    const draft = parseTrailDraft({ title: 'Loop', rewards: [{ title: ' ' }] })
    expect(publishChecklist(draft, 1).items.find((i) => i.code === 'rewards')?.ok).toBe(false)
    const named = parseTrailDraft({ title: 'Loop', rewards: [{ title: 'Tea' }] })
    expect(publishChecklist(named, 1).items.find((i) => i.code === 'rewards')?.ok).toBe(true)
    expect(canonicalContent(named)).not.toBe(canonicalContent(parseTrailDraft({ title: 'Loop' })))
  })
})
