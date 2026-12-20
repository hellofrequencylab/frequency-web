// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PracticeBudget } from './shear-budget'
import { Earnings } from './admin/shear-map/earnings'

describe('Practice estimates', () => {
  const container = document.createElement('div')
  let root: ReturnType<typeof createRoot>
  const change = (type: string, value: string) => {
    const input = container.querySelector<HTMLInputElement>('input[type="' + type + '"]')!
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    act(() => { input.dispatchEvent(new Event('input', { bubbles: true })) })
  }
  const press = (name: string) => act(() => {
    Array.from(container.querySelectorAll('button')).find(b => b.textContent === name)!.click()
  })
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    root = createRoot(container)
  })
  afterEach(() => {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  })

  it('estimates only software and offers no earnings control to members', () => {
    act(() => root.render(<PracticeBudget />))
    expect(container.textContent).toContain('$49 / month')
    expect(container.textContent).not.toMatch(/earnings|wholesale|practitioners/i)
    press('Annual')
    expect(container.textContent).toContain('$490 / year')
    change('range', '175')
    expect(container.textContent).toContain('$1,750 / year')
    expect(container.textContent).toContain('30,200 contacts')
    press('Back to $49')
    expect(container.textContent).toContain('$490 / year')
  })

  it('keeps the two partner scenarios separate and rejects invalid headcounts', () => {
    act(() => root.render(<Earnings share={20} discount={25} />))
    expect(container.textContent).toContain('$58.80 / month')
    press('Annual')
    expect(container.textContent).toContain('$588.00 / year')
    expect(container.textContent).toContain('$2,205.00 total per year')
    change('number', '0')
    expect(container.textContent).toContain('Enter a whole number')
    expect(container.textContent).not.toContain('total per year')
    change('number', '2')
    change('range', '99')
    expect(container.textContent).toContain('$396.00 / year')
  })
})
