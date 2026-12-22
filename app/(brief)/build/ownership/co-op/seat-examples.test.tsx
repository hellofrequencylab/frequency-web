// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SeatExamples } from './seat-examples'

let node: HTMLDivElement
let root: Root
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  node = document.createElement('div')
  document.body.appendChild(node)
  root = createRoot(node)
  act(() => root.render(<SeatExamples />))
})
afterEach(() => {
  act(() => root.unmount())
  node.remove()
  vi.unstubAllGlobals()
})

const button = (name: string) => Array.from(node.querySelectorAll('button'))
  .find(b => (b.getAttribute('aria-label') ?? b.textContent) === name)!
const click = (name: string) => act(() => button(name).click())
const receipts = () => Array.from(node.querySelectorAll('.mp-receipt > strong'), el => el.textContent)
const details = (question: string) => Array.from(node.querySelectorAll('details'))
  .find(item => item.querySelector('summary')?.textContent === question)!

describe('Seat examples', () => {
  it('keeps the Commons and one vote each fixed at all five seat counts', () => {
    const slider = node.querySelector('input')!
    expect(slider.getAttribute('aria-valuetext')).toBe('500 seatholders')
    for (const [i, count] of ['500', '1,000', '10,000', '100,000', '1,000,000'].entries()) {
      act(() => {
        // Set through the browser setter so React sees an input interaction.
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(slider, String(i))
        slider.dispatchEvent(new Event('input', { bubbles: true }))
      })
      expect(Array.from(node.querySelectorAll('.mp-totals dd'), el => el.textContent))
        .toEqual([count, '1', '25%'])
      expect(receipts()).toEqual(['$25,000', '$7.50'])
    }
    expect(slider.getAttribute('aria-valuetext')).toBe('1,000,000 seatholders')
    click('Reset examples')
    expect(slider.getAttribute('aria-valuetext')).toBe('500 seatholders')
  })

  it('pays Community Shares first, then sends half back as patronage and keeps half', () => {
    const rows = Array.from(node.querySelector('.mp-receipt')!.querySelectorAll('dl > div'), row => row.textContent)
    expect(rows).toEqual([
      'Paid to Community Shares first$0', 'Back to seatholders as patronage$12,500', 'Kept in the cooperative$12,500',
    ])
  })

  it('only returns patronage on the selected purchases from a positive program surplus', () => {
    click('Add one pass')
    expect(receipts()).toEqual(['$25,000', '$15.00'])
    expect(node.textContent).toContain('$285.00')
    click('$0')
    expect(receipts()).toEqual(['$25,000', '$0.00'])
    click('$1,200')
    expect(receipts()).toEqual(['$25,000', '$30.00'])
    click('Remove one pass')
    click('Remove one pass')
    expect(button('Remove one pass').disabled).toBe(true)
    expect(receipts()).toEqual(['$25,000', '$0.00'])
    for (let n = 0; n < 40; n++) click('Add one pass')
    expect(button('Add one pass').disabled).toBe(true)
    expect(receipts()).toEqual(['$25,000', '$600.00'])
    click('Reset examples')
    expect(receipts()).toEqual(['$25,000', '$7.50'])
    expect(button('$600').getAttribute('aria-pressed')).toBe('true')
  })

  it('speaks of seatholders and patronage, and describes Community Shares in words only', () => {
    // A person with a seat is a seatholder, and what comes back to them is patronage.
    expect(node.textContent).not.toMatch(/\bmembers?\b|refund/i)
    expect(details('What would $25 get me?').textContent).toContain('one vote, whatever else you own')
    // The Well Rule is told in words: no rate, price, cap, multiple or worked example.
    const shares = details('What are Community Shares?').textContent!
    expect(shares).toContain('the last twelve months of the People’s Share cover what is already owed, with room to spare')
    expect(shares).not.toMatch(/[0-9$%]/)
  })
})
