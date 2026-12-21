import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

// counterValue below is the real rule. The record it sits beside is not needed to draw a number, so it is
// left out, and any read through it would fail the test.
vi.mock('@/lib/fifth-seat/reservations', () => ({}))

import { COUNTER_FLOOR } from '@/lib/fifth-seat/core'
import { counterValue } from '@/lib/fifth-seat/counter'
import { SeatCounter } from './seat-counter'

const text = (html: string) => html.replace(/<[^>]+>/g, '')

describe('SeatCounter', () => {
  it('is not on the page at all while the count is null: no frame, no placeholder', () => {
    expect(renderToStaticMarkup(<SeatCounter count={null} />)).toBe('')
  })

  it('draws nothing at 49 real people and the number at 50', () => {
    expect(renderToStaticMarkup(<SeatCounter count={counterValue(49)} />)).toBe('')
    expect(renderToStaticMarkup(<SeatCounter count={counterValue(50)} />)).toBe(
      '<p class="fst-card"><span class="fst-count">50</span> <span class="fst-count-label">people have reserved a seat.</span></p>',
    )
  })

  it('follows the floor wherever it is set', () => {
    expect(renderToStaticMarkup(<SeatCounter count={counterValue(COUNTER_FLOOR - 1)} />)).toBe('')
    expect(text(renderToStaticMarkup(<SeatCounter count={counterValue(COUNTER_FLOOR)} />))).toBe(`${COUNTER_FLOOR} people have reserved a seat.`)
  })

  it('writes a large count the way a person reads it', () => {
    expect(text(renderToStaticMarkup(<SeatCounter count={1204} />))).toBe('1,204 people have reserved a seat.')
    expect(text(renderToStaticMarkup(<SeatCounter count={12050} />))).toBe('12,050 people have reserved a seat.')
  })

  it('states one fact and nothing else: no target, no bar, no push, no comparison', () => {
    const html = renderToStaticMarkup(<SeatCounter count={137} />)
    expect(html).not.toMatch(/<progress|<meter|role="progressbar"|<a |<button/)
    expect(text(html)).toBe('137 people have reserved a seat.')
    expect(text(html)).not.toMatch(/300|500|%|left|only|join|hurry|last|more|goal|of \d/i)
  })
})
