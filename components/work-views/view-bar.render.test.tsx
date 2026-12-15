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
