// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemberProgram } from './member-program'

let node: HTMLDivElement
let root: Root
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  node = document.createElement('div')
  document.body.appendChild(node)
  root = createRoot(node)
  act(() => root.render(<MemberProgram />))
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

describe('Member examples', () => {
  it('keeps the collective stake and per-person vote fixed at all five membership sizes', () => {
    const slider = node.querySelector('input')!
    for (const [i, amount] of ['$2,500', '$25,000', '$250,000', '$2,500,000', '$25,000,000'].entries()) {
      act(() => {
        // Set through the browser setter so React sees an input interaction.
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(slider, String(i))
        slider.dispatchEvent(new Event('input', { bubbles: true }))
      })
      expect(Array.from(node.querySelectorAll('.mp-totals dd'), el => el.textContent))
        .toEqual([amount, '1', '20%'])
      expect(receipts()).toEqual(['$20,000', '$7.50'])
    }
    expect(slider.getAttribute('aria-valuetext')).toBe('1,000,000 members')
    click('Reset examples')
    expect(slider.getAttribute('aria-valuetext')).toBe('1,000 members')
  })

  it('only refunds the selected purchases from a positive program surplus', () => {
    click('Add one pass')
    expect(receipts()).toEqual(['$20,000', '$15.00'])
    expect(node.textContent).toContain('$285.00')
    click('$0')
    expect(receipts()).toEqual(['$20,000', '$0.00'])
    click('$1,200')
    expect(receipts()).toEqual(['$20,000', '$30.00'])
    click('Remove one pass')
    click('Remove one pass')
    expect(button('Remove one pass').disabled).toBe(true)
    expect(receipts()).toEqual(['$20,000', '$0.00'])
    for (let n = 0; n < 40; n++) click('Add one pass')
    expect(button('Add one pass').disabled).toBe(true)
    expect(receipts()).toEqual(['$20,000', '$600.00'])
    click('Reset examples')
    expect(receipts()).toEqual(['$20,000', '$7.50'])
    expect(button('$600').getAttribute('aria-pressed')).toBe('true')
  })
})
