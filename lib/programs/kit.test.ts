import { describe, expect, it } from 'vitest'
import { KIT_SLOTS, KIT_SLOT_KEYS, PROGRAM_KIT, fillerFor, kitProgress, kitView } from './kit'

describe('program kit template', () => {
  it('has unique slot keys that fit the table check', () => {
    expect(KIT_SLOT_KEYS.size).toBe(KIT_SLOTS.length)
    for (const s of KIT_SLOTS) expect(s.key).toMatch(/^[a-z][a-z0-9_]{1,40}$/)
  })

  it('fills the program name into every filler prompt', () => {
    for (const s of KIT_SLOTS) {
      const text = fillerFor(s, 'Meld')
      expect(text).toContain('Meld')
      expect(text).not.toContain('{program}')
    }
  })

  it('shows filler for a slot with no row, and draft or ready once written', () => {
    const view = kitView('Meld', [
      { slot: 'promise', body: 'Work beside people.', image_url: null, link_url: null, status: 'ready' },
      { slot: 'audience', body: 'Solo owners', image_url: null, link_url: null, status: 'draft' },
      { slot: 'cover', body: 'words only', image_url: null, link_url: null, status: 'ready' },
      { slot: 'not_a_slot', body: 'x', image_url: null, link_url: null, status: 'ready' },
    ])
    const slots = view.flatMap((g) => g.slots)
    expect(view.map((g) => g.key)).toEqual(PROGRAM_KIT.map((g) => g.key))
    expect(slots.find((s) => s.key === 'promise')?.status).toBe('ready')
    expect(slots.find((s) => s.key === 'audience')?.status).toBe('draft')
    expect(slots.find((s) => s.key === 'cover')?.status).toBe('filler')
    expect(slots.find((s) => s.key === 'about')?.status).toBe('filler')
    expect(slots).toHaveLength(KIT_SLOTS.length)
  })

  it('keeps blanks out of both the kit and its readiness count', () => {
    const rows = ['cover', 'host_training', 'promise'].map((slot) => ({
      slot, image_url: ' ', link_url: '\t', body: '  ', status: 'ready',
    }))
    expect(kitProgress(rows)).toEqual({ ready: 0, written: 0, total: KIT_SLOTS.length })
    expect(kitView('Meld', rows).flatMap((g) => g.slots).every((s) => s.status === 'filler')).toBe(true)
  })

  it('counts progress over the template only', () => {
    const p = kitProgress([
      { slot: 'promise', body: 'a', image_url: null, link_url: null, status: 'ready' },
      { slot: 'audience', body: 'b', image_url: null, link_url: null, status: 'draft' },
      { slot: 'cover', body: '', image_url: 'https://x.test/a.png', link_url: null, status: 'ready' },
      { slot: 'not_a_slot', body: 'x', image_url: null, link_url: null, status: 'ready' },
    ])
    expect(p).toEqual({ ready: 2, written: 3, total: KIT_SLOTS.length })
  })
})
