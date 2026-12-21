// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { FounderProgram } from './founder-program'

it('updates the receipt and four-founder example together and resets every control', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    act(() => root.render(<FounderProgram />))
    const [purchase, valuation] = host.querySelectorAll<HTMLInputElement>('input[type=range]')
    const receipt = host.querySelector('.fp-receipt')!
    const chart = host.querySelector('.fp-group')!
    const slide = (input: HTMLInputElement, value: number) => act(() => {
      input.valueAsNumber = value
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const press = (text: string) => act(() => Array.from(host.querySelectorAll('button')).find(button => button.textContent === text)!.click())
    expect(receipt.textContent).toContain('$5,000')
    slide(purchase, 0.25)
    expect(receipt.textContent).toContain('$250')
    expect(chart.textContent).toContain('41%')
    expect(chart.textContent).toContain('Member co-op20%')
    slide(valuation, 3_000_000)
    press('Pay in full')
    expect(receipt.textContent).toContain('One payment to seller$7,500')
    expect(chart.textContent).toContain('$30,000')
    slide(purchase, 0)
    expect(receipt.textContent).toContain('No purchase selected')
    expect(chart.textContent).toContain('40%')
    press('Reset')
    expect(receipt.textContent).toContain('Monthly payment to seller$5,000')
    expect(chart.textContent).toContain('$240,000')
    expect(chart.textContent).toContain('60%')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
