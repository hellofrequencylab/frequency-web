// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OwnershipCalculator } from './calculator'

let node: HTMLDivElement
let root: Root
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  node = document.createElement('div')
  document.body.appendChild(node)
  root = createRoot(node)
  act(() => root.render(<OwnershipCalculator />))
})
afterEach(() => {
  act(() => root.unmount())
  node.remove()
  vi.unstubAllGlobals()
})

const [SEASON, STAGE, PEOPLE] = [0, 1, 2]
const press = (name: string) => act(() => Array.from(node.querySelectorAll('button')).find(b => b.textContent === name)!.click())
const type = (name: string, value: string) => act(() => {
  const input = node.querySelector<HTMLInputElement>('input[name="' + name + '"]')!
  // Set through the browser setter so React sees an input interaction.
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
})
const panel = (index: number) => node.querySelectorAll('.seat-panel')[index]
const metric = (index: number) => panel(index).querySelector('.seat-receipt strong')!.textContent
const note = (index: number) => panel(index).querySelector('.seat-receipt p')!.textContent
const rows = (index: number): Record<string, string> => Object.fromEntries(
  Array.from(panel(index).querySelectorAll('dl > div'), row => [row.querySelector('dt')!.textContent, row.querySelector('dd')!.textContent]),
)

describe('The Fifth Seat calculator', () => {
  it('fills the reserve first, splits the rest four ways and splits nothing in a loss season', () => {
    expect(metric(SEASON)).toBe('$12,500')
    expect(rows(SEASON)).toMatchObject({
      'Reserve: three months of costs': '$42,000', 'Goes to the reserve first': '$2,500',
      'Reinvest · 25%': '$3,125', 'Builders · 40%': '$5,000', 'People’s Share · 25%': '$3,125', 'Care · 10%': '$1,250',
    })
    press('Loss')
    expect(metric(SEASON)).toBe('$0')
    expect(note(SEASON)).toBe('This season lost money. Nothing is split.')
    expect(metric(PEOPLE)).toBe('$0')
    expect(note(PEOPLE)).toContain('Nothing is left to split this season')
    press('Tight cash')
    expect(metric(SEASON)).toBe('$0')
    expect(note(SEASON)).toContain('The reserve takes everything this season.')
    press('Growth')
    expect(rows(SEASON)).toMatchObject({ 'Reserve: three months of costs': '$210,000', 'People’s Share · 25%': '$18,000' })
    press('Reset all')
    expect(metric(SEASON)).toBe('$12,500')
  })

  it('steps through the three moments by role and lifts the People’s Share with the Commons', () => {
    press('Stage')
    expect(panel(STAGE).getAttribute('data-active')).toBe('true')
    expect(rows(STAGE)).toMatchObject({ 'The Janitor': '75%', 'Other Stewards': '0%', 'People’s Share of the split': '25%', 'Builders’ share of the split': '40%' })
    press('Open seats filled')
    expect(metric(STAGE)).toBe('25%')
    expect(rows(STAGE)).toMatchObject({ 'The Janitor': '40%', 'Other Stewards': '35%', 'People’s Share of the split': '25%' })
    press('Year seven')
    expect(metric(STAGE)).toBe('about 40%')
    expect(rows(STAGE)).toEqual({
      'The Janitor': 'about 20%', 'Other Stewards': 'about 40%',
      'People’s Share of the split': '40%', 'Builders’ share of the split': '25%', 'Reinvest': '25%', 'Care': '10%',
    })
    expect(note(STAGE)).toContain('Who holds what is an illustration, not a promise.')
    // Every view shares the same numbers.
    expect(rows(SEASON)).toMatchObject({ 'Builders · 25%': '$3,125', 'People’s Share · 40%': '$5,000' })

    // Between the three moments the model does not say who holds what, so the calculator does not either.
    type('commonsPct', '30')
    expect(metric(STAGE)).toBe('30%')
    expect(rows(STAGE)).toEqual({ 'People’s Share of the split': '30%', 'Builders’ share of the split': '35%', 'Reinvest': '25%', 'Care': '10%' })
    expect(note(STAGE)).toContain('Your own figure for the Commons.')

    // The Commons is locked at 25%. A lower figure is refused and the reader is told what is used.
    type('commonsPct', '20')
    expect(metric(STAGE)).toBe('25%')
    expect(panel(STAGE).querySelector('.seat-amount small')?.textContent).toBe('Using 25. Enter a whole number from 25 to 40.')
    expect(rows(SEASON)).toMatchObject({ 'Builders · 40%': '$5,000', 'People’s Share · 25%': '$3,125' })
  })

  it('pays what is owed to Community Shares first, then half back as patronage', () => {
    expect(rows(PEOPLE)).toEqual({
      'The People’s Share · 25%': '$3,125', 'Paid to Community Shares first': '$0',
      'Back to seatholders as patronage': '$1,562.50', 'Kept in the cooperative': '$1,562.50',
    })
    type('communityOwed', '1000')
    expect(metric(PEOPLE)).toBe('$1,062.50')
    expect(rows(PEOPLE)).toMatchObject({
      'Paid to Community Shares first': '$1,000', 'Back to seatholders as patronage': '$1,062.50', 'Kept in the cooperative': '$1,062.50',
    })
    type('communityOwed', '5000')
    expect(rows(PEOPLE)).toMatchObject({
      'Paid to Community Shares first': '$3,125', 'Back to seatholders as patronage': '$0', 'Kept in the cooperative': '$0',
      'Owed but not covered this season': '$1,875',
    })
    // What is owed comes out of the People's Share only.
    expect(rows(SEASON)).toMatchObject({ 'Reinvest · 25%': '$3,125', 'Builders · 40%': '$5,000', 'Care · 10%': '$1,250' })
    press('Reset all')
    expect(rows(PEOPLE)).toMatchObject({ 'Paid to Community Shares first': '$0', 'Back to seatholders as patronage': '$1,562.50' })
    expect(rows(PEOPLE)).not.toHaveProperty('Owed but not covered this season')
    // The calculator sets no terms for Community Shares: a plain dollar amount and nothing else.
    expect(panel(PEOPLE).querySelectorAll('input')).toHaveLength(1)
    expect(note(PEOPLE)).toContain('This view takes a plain dollar amount and sets no terms.')
  })
})
