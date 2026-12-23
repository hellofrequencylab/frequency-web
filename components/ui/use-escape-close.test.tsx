// @vitest-environment jsdom
import { act, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useEscapeClose } from './use-escape-close'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root
let host: HTMLElement
beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})
const render = (node: React.ReactNode) => act(() => root.render(node))
const byText = (t: string) => [...host.querySelectorAll<HTMLElement>('a,button')].find((e) => e.textContent === t) ?? null
const click = (t: string) => act(() => byText(t)!.click())
const press = (t: string, key: string) => act(() => void byText(t)!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })))

function Menu() {
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  useEscapeClose(open, () => setOpen(false), btn)
  return (
    <div>
      <button ref={btn} onClick={() => setOpen(true)}>More</button>
      {open && <a href="#x">Edit</a>}
    </div>
  )
}

describe('useEscapeClose', () => {
  it('open: Escape closes the panel, returns focus, and never reaches the dialog around it', () => {
    const outer = vi.fn()
    document.addEventListener('keydown', outer)
    render(<Menu />)
    click('More')
    press('Edit', 'Escape')
    expect(byText('Edit')).toBeNull()
    expect(document.activeElement).toBe(byText('More'))
    expect(outer).not.toHaveBeenCalled()
    document.removeEventListener('keydown', outer)
  })

  it('closed: Escape passes through', () => {
    const outer = vi.fn()
    document.addEventListener('keydown', outer)
    render(<Menu />)
    press('More', 'Escape')
    expect(outer).toHaveBeenCalledTimes(1)
    document.removeEventListener('keydown', outer)
  })

  it('any other key leaves the panel open', () => {
    render(<Menu />)
    click('More')
    press('Edit', 'a')
    expect(byText('Edit')).toBeTruthy()
  })
})
