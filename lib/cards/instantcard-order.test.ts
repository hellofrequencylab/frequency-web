import { afterEach, describe, expect, it, vi } from 'vitest'
import { balanceCovers, cardDataJson, instantCardOrderingEnabled, printJobForm, submitPrintJob } from './instantcard-order'

afterEach(() => vi.unstubAllEnvs())

const fields = [
  { type: 'text', token: 'name', label: 'Name' },
  { type: 'text', token: 'card_link', label: 'Card link' },
  { type: 'image', token: 'big_number', label: 'Big number' },
]

describe('cardDataJson', () => {
  it('builds the JSON string by label, blank text allowed', () => {
    const out = cardDataJson(fields, { name: 'Daniel', 'Big number': 'data:image/png;base64,AAA' })
    expect(out.ok).toBe(true)
    if (out.ok) {
      expect(JSON.parse(out.json)).toEqual([
        { type: 'text', token: 'name', label: 'Name', value: 'Daniel' },
        { type: 'text', token: 'card_link', label: 'Card link', value: '' },
        { type: 'image', token: 'big_number', label: 'Big number', value: 'data:image/png;base64,AAA' },
      ])
    }
  })
  it('refuses a photo field without a data URI', () => {
    expect(cardDataJson(fields, { 'Big number': 'https://x.com/a.png' })).toEqual({ ok: false, missing: ['Big number'] })
  })
})

describe('printJobForm', () => {
  it('sends card ids as a JSON string and a one-off address', () => {
    const f = printJobForm(['264214'], '7', { fullName: 'A B', line1: '1 Main', city: 'Oceanside', state: 'CA', zip: '92054', country: 'US' })
    expect(f['print_job[card_ids]']).toBe('[264214]')
    expect(f['print_job[address][address1]']).toBe('1 Main')
    expect(f).not.toHaveProperty('print_job[address_id]')
    expect(f).not.toHaveProperty('print_job[address][address2]')
  })
})

describe('money guards', () => {
  it('ordering is off unless the switch is on', () => {
    expect(instantCardOrderingEnabled()).toBe(false)
    vi.stubEnv('INSTANTCARD_ORDERING', 'on')
    expect(instantCardOrderingEnabled()).toBe(true)
  })
  it('submit refuses while off and sends nothing', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    expect(await submitPrintJob('1')).toMatchObject({ ok: false })
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })
  it('the balance check fails closed', () => {
    expect(balanceCovers(null)).toBe(false)
    expect(balanceCovers({ balance: '100.00' })).toBe(false)
    expect(balanceCovers({ sufficient: false })).toBe(false)
    expect(balanceCovers({ data: { sufficient: true } })).toBe(true)
  })
})
