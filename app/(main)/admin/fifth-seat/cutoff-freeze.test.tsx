import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FreezeResult } from './cutoff-actions'

// The freeze button and what it says back. The action state is stubbed, so each answer the server can give
// is rendered without a browser: nothing pressed yet, waiting, frozen, already frozen, and refused.

const state = vi.hoisted(() => ({ result: null as unknown, pending: false }))

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useActionState: () => [state.result, () => {}, state.pending],
}))
vi.mock('./cutoff-actions', () => ({ freezeCutoffRead: async () => ({ ok: true, already: false }) }))

import { FreezeReadForm } from './cutoff-freeze'

const DAY = '2027-01-31'
const render = (offer: boolean, result: FreezeResult | null = null, pending = false) => {
  Object.assign(state, { result, pending })
  return renderToStaticMarkup(<FreezeReadForm day={DAY} offer={offer} />)
}
const said = (html: string) => (html.match(/<p role="status">(.*?)<\/p>/)?.[1] ?? '').replace(/<[^>]+>/g, '')

beforeEach(() => Object.assign(state, { result: null, pending: false }))

describe('the freeze button', () => {
  it('offers one button that sends the cut-off day and nothing else, and says nothing until it is pressed', () => {
    const html = render(true)
    expect(html).toContain('Freeze this read')
    expect(html.match(/<input[^>]*>/g)).toEqual([`<input type="hidden" name="cutoff" value="${DAY}"/>`])
    expect(html).toContain('<p role="status"></p>')
    expect(html).not.toContain('disabled')
  })

  it('cannot be pressed twice while the answer is on its way, and keeps its label', () => {
    const html = render(true, null, true)
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-busy="true"[^>]*>Freeze this read<\/button>/)
  })

  it('shows no button when the read may not be frozen, and still keeps a place for the answer', () => {
    const html = render(false)
    expect(html).not.toContain('<form')
    expect(html).not.toContain('Freeze this read')
    expect(html).toContain('<p role="status"></p>')
  })
})

describe('what it says back', () => {
  it('says the read is frozen, once the page has come back without the button', () => {
    const html = render(false, { ok: true, already: false })
    expect(said(html)).toBe('Frozen. These numbers are now the answer for this day.')
    expect(html).not.toContain('<form')
    expect(html).not.toContain('text-danger')
  })

  it('says a read was already frozen and that nothing changed', () => {
    expect(said(render(false, { ok: true, already: true }))).toBe('A read was already frozen for this day. Nothing was changed.')
  })

  it("shows the server's reason, marked as a problem, and leaves the button to try again", () => {
    const html = render(true, { ok: false, error: 'That could not be saved just now. Nothing was changed. Try again in a minute.' })
    expect(said(html)).toBe('That could not be saved just now. Nothing was changed. Try again in a minute.')
    expect(html).toContain('text-danger')
    expect(html).toContain('Freeze this read')
  })
})
