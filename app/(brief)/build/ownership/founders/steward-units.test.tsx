// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { StewardUnits } from './steward-units'

it('steps through the three moments by role, keeps each one whole and never asks for a price', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    act(() => root.render(<StewardUnits />))
    const receipt = host.querySelector('.fp-receipt')!
    const rows = () => Array.from(receipt.querySelectorAll('dl > div'), row => row.textContent)
    const bars = () => Array.from(receipt.querySelectorAll<HTMLElement>('.fp-chart span'), bar => [bar.dataset.ring, bar.style.flexGrow])
    const total = () => bars().reduce((sum, [, grow]) => sum + Number(grow), 0)
    const pressed = () => Array.from(host.querySelectorAll('button[aria-pressed=true]'), button => button.textContent)
    const press = (text: string) => act(() => Array.from(host.querySelectorAll('button')).find(button => button.textContent === text)!.click())

    expect(pressed()).toEqual(['Day one'])
    expect(receipt.querySelector('strong')?.textContent).toBe('Day one')
    expect(rows()).toEqual(['The Janitor75%', 'Other Stewards0%', 'The Commons25%'])
    // A ring that holds nothing draws no bar.
    expect(bars()).toEqual([['janitor', '75'], ['commons', '25']])
    expect(total()).toBe(100)

    press('Open seats filled')
    expect(pressed()).toEqual(['Open seats filled'])
    expect(receipt.querySelector('strong')?.textContent).toBe('About 2028')
    expect(rows()).toEqual(['The Janitor40%', 'Other Stewards35%', 'The Commons25%'])
    expect(bars()).toEqual([['janitor', '40'], ['stewards', '35'], ['commons', '25']])
    expect(total()).toBe(100)

    press('Year seven')
    expect(receipt.querySelector('strong')?.textContent).toBe('Year seven')
    expect(rows()).toEqual(['The Janitorabout 20%', 'Other Stewardsabout 40%', 'The Commonsabout 40%'])
    expect(receipt.textContent).toContain('approximate')
    expect(total()).toBe(100)

    press('Day one')
    expect(rows()).toEqual(['The Janitor75%', 'Other Stewards0%', 'The Commons25%'])

    // Nothing to type and nothing priced: the three moments are the only controls.
    expect(host.querySelectorAll('input, select, textarea')).toHaveLength(0)
    expect(Array.from(host.querySelectorAll('button'), button => button.textContent))
      .toEqual(['Day one', 'Open seats filled', 'Year seven'])
    expect(host.textContent).not.toContain('$')
    expect(host.textContent).toContain('An illustration by role, not a promise.')
    expect(host.textContent).toContain('California counsel and a tax adviser review everything before any money is accepted.')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
