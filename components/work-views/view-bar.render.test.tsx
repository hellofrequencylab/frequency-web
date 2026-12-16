// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_WORK_VIEW } from '@/lib/work-views/view'
import { ViewBar } from './view-bar'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const COLUMNS = [
  { key: 'owner', label: 'Owner' },
  { key: 'type', label: 'Type' },
]
const showButton = () => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Show') ?? null
const box = (label: string) => [...host.querySelectorAll('label')].find((l) => l.textContent?.trim() === label)?.querySelector('input') ?? null

describe('the view bar Show button', () => {
  it('is absent on a layout with no columns', () => {
    act(() => root.render(<ViewBar view={DEFAULT_WORK_VIEW} onChange={() => {}} people={[]} viewerId={null} />))
    expect(showButton()).toBeNull()
  })

  it('opens a checkbox per column, ticked when shown, and reports the new hidden set', () => {
    const onHiddenChange = vi.fn()
    act(() => root.render(<ViewBar view={DEFAULT_WORK_VIEW} onChange={() => {}} people={[]} viewerId={null} columns={COLUMNS} hidden={['type']} onHiddenChange={onHiddenChange} />))
    const show = showButton()!
    expect(show.getAttribute('aria-expanded')).toBe('false')
    act(() => show.click())
    expect(box('Owner')?.checked).toBe(true)
    expect(box('Type')?.checked).toBe(false)
    act(() => box('Owner')!.click())
    expect(onHiddenChange).toHaveBeenLastCalledWith(['type', 'owner'])
    act(() => box('Type')!.click())
    expect(onHiddenChange).toHaveBeenLastCalledWith([])
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(box('Owner')).toBeNull()
  })
})

// ON A PHONE THE BAR IS ONE BUTTON (Projects redesign build brief, step 8).
describe('the view bar on a phone', () => {
  const sheet = () => document.querySelector('[data-view-sheet]')
  it('folds into a View button that opens the same controls in a sheet, and says how many are changed', () => {
    const onChange = vi.fn()
    const onHiddenChange = vi.fn()
    act(() => root.render(<ViewBar view={{ ...DEFAULT_WORK_VIEW, status: 'overdue' }} onChange={onChange} people={[]} viewerId="me" columns={COLUMNS} hidden={[]} onHiddenChange={onHiddenChange} />))
    const button = host.querySelector('[data-view-button]') as HTMLButtonElement
    expect(button.textContent).toBe('View · 1 changed')
    expect(button.parentElement!.className).toContain('md:hidden')
    expect(sheet()).toBeNull()
    act(() => button.click())
    const controls = [...sheet()!.querySelectorAll('select')].map((s) => s.getAttribute('aria-label'))
    expect(controls).toEqual(['Group by', 'Whose', 'Status', 'Sort by'])
    const whose = sheet()!.querySelector('select[aria-label="Whose"]') as HTMLSelectElement
    act(() => {
      whose.value = 'me'
      whose.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_WORK_VIEW, status: 'overdue', owner: 'me' })
    // The columns are plain checkboxes in the sheet, no second popover.
    const type = [...sheet()!.querySelectorAll('label')].find((l) => l.textContent?.trim() === 'Type')!.querySelector('input')!
    act(() => type.click())
    expect(onHiddenChange).toHaveBeenLastCalledWith(['type'])
    act(() => ([...sheet()!.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Done') as HTMLButtonElement).click())
    expect(sheet()).toBeNull()
  })

  it('reads plain "View" when nothing is changed', () => {
    act(() => root.render(<ViewBar view={DEFAULT_WORK_VIEW} onChange={() => {}} people={[]} viewerId={null} />))
    expect(host.querySelector('[data-view-button]')!.textContent).toBe('View')
  })
})
