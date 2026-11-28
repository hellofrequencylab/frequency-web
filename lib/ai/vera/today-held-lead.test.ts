import { describe, it, expect, beforeEach, vi } from 'vitest'

// SCAN-1391: Vera's draft for a lead she holds. In voice (no dashes), grounded in the signal, and it
// always returns something a person can use, with or without AI.

const h = vi.hoisted(() => ({ available: true, overBudget: false, text: 'Hi Sam. Want to talk Thursday?', throws: false, calls: 0 }))

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/ai/usage', () => ({
  aiAvailable: vi.fn(async () => h.available),
  featureOverBudget: vi.fn(async () => h.overBudget),
}))
vi.mock('@/lib/ai/complete', () => ({
  AiUnavailableError: class extends Error {},
  completeText: vi.fn(async () => {
    h.calls += 1
    if (h.throws) throw new Error('down')
    return { text: h.text }
  }),
}))

import { draftHeldLeadNextTouch, fallbackNextTouch } from './today'

const signal = { name: 'Sam', stage: 'New lead', recent: ['To them: Doors open Jan 1'], daysSinceTouch: 9 }

beforeEach(() => {
  Object.assign(h, { available: true, overBudget: false, text: 'Hi Sam. Want to talk Thursday?', throws: false, calls: 0 })
})

describe('fallbackNextTouch', () => {
  it('says hello to a brand new lead, checks back on a quiet one, follows up on a fresh one', () => {
    expect(fallbackNextTouch({ ...signal, recent: [], daysSinceTouch: null })).toContain('Say hello to Sam')
    expect(fallbackNextTouch(signal)).toContain('It has been 9 days')
    expect(fallbackNextTouch({ ...signal, daysSinceTouch: 2 })).toContain('Follow up with Sam')
  })
  it('never uses a dash', () => {
    for (const d of [null, 2, 30]) expect(fallbackNextTouch({ ...signal, daysSinceTouch: d })).not.toMatch(/[—–]/)
  })
})

describe('draftHeldLeadNextTouch', () => {
  it('returns the model draft when AI is on', async () => {
    expect(await draftHeldLeadNextTouch(signal)).toBe('Hi Sam. Want to talk Thursday?')
  })
  it('falls back without calling the model when AI is off or over budget', async () => {
    h.available = false
    expect(await draftHeldLeadNextTouch(signal)).toBe(fallbackNextTouch(signal))
    h.available = true
    h.overBudget = true
    expect(await draftHeldLeadNextTouch(signal)).toBe(fallbackNextTouch(signal))
    expect(h.calls).toBe(0)
  })
  it('falls back on an empty answer or an error, never throws', async () => {
    h.text = '   '
    expect(await draftHeldLeadNextTouch(signal)).toBe(fallbackNextTouch(signal))
    h.throws = true
    expect(await draftHeldLeadNextTouch(signal)).toBe(fallbackNextTouch(signal))
  })
})
