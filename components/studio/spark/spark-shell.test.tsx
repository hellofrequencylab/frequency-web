// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ usePathname: () => '/events/new', useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

import { SparkShell } from './spark-shell'

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const step = (n: number, body: React.ReactNode) =>
  act(async () => {
    root.render(
      <SparkShell eyebrow="New event" title="Start" step={n} totalSteps={3} stepLabel={`Step ${n}`} draftScopeKey={null} onNext={() => {}}>
        {body}
      </SparkShell>,
    )
  })

describe('SparkShell focus between steps (LIVE-4795)', () => {
  it('leaves the cursor in a question that asked for it', async () => {
    await step(1, <p>Pick a way to start</p>)
    await step(2, <textarea key="what" aria-label="What is the event" autoFocus />)
    expect(document.activeElement?.getAttribute('aria-label')).toBe('What is the event')
    await step(3, <input key="when" aria-label="When" autoFocus />)
    expect(document.activeElement?.getAttribute('aria-label')).toBe('When')
  })

  it('still moves to the top of a step that has no such field', async () => {
    await step(1, <p>Pick a way to start</p>)
    await step(2, <p>Review</p>)
    expect(document.activeElement).not.toBe(document.body)
    expect(document.activeElement?.textContent).toContain('Review')
  })
})

describe('SparkShell while the saved page opens (LIVE-4797)', () => {
  it('says what happened and holds the button', async () => {
    await act(async () => {
      root.render(
        <SparkShell eyebrow="New trail" title="Name it" step={1} totalSteps={2} draftScopeKey={null} onNext={() => {}} progress="Your trail is saved. Opening it now…">
          <p>Fields</p>
        </SparkShell>,
      )
    })
    expect(host.querySelector('[role=status]')?.textContent).not.toBeNull()
    expect(host.textContent).toContain('Your trail is saved. Opening it now…')
    expect([...host.querySelectorAll('button')].find((b) => b.textContent === 'Continue')?.disabled).toBe(true)
  })
})

describe('SparkShell when a save is refused (LIVE-4799)', () => {
  it('brings the reason into view once, and not again while it rewords itself', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    const draw = (error: string | null) =>
      act(async () => {
        root.render(
          <SparkShell eyebrow="New practice" title="Start" step={1} totalSteps={2} draftScopeKey={null} onNext={() => {}} error={error}>
            <p>A tall list of choices</p>
          </SparkShell>,
        )
      })
    await draw(null)
    expect(scroll).not.toHaveBeenCalled()
    await draw('That practice did not save. Try again.')
    expect(scroll).toHaveBeenCalledTimes(1)
    expect(host.textContent).toContain('That practice did not save. Try again.')
    await draw('Still needed: Name.')
    expect(scroll).toHaveBeenCalledTimes(1)
  })

  it('leaves the page alone while someone is typing', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    const draw = (error: string | null) =>
      act(async () => {
        root.render(
          <SparkShell eyebrow="New product" title="Details" step={1} totalSteps={2} draftScopeKey={null} onNext={() => {}} error={error}>
            <input aria-label="Name" />
          </SparkShell>,
        )
      })
    await draw(null)
    host.querySelector('input')?.focus()
    await draw('Still needed: Price.')
    expect(scroll).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(host.querySelector('input'))
  })
})

describe('SparkShell on a slow save (LIVE-4826)', () => {
  it('says it is still working after two seconds, and stops when it is done', async () => {
    vi.useFakeTimers()
    try {
      const draw = (busy: boolean) =>
        act(async () => {
          root.render(
            <SparkShell eyebrow="New product" title="Check it" step={1} totalSteps={2} draftScopeKey={null} onNext={() => {}} busy={busy}>
              <p>Review</p>
            </SparkShell>,
          )
        })
      await draw(true)
      expect(host.textContent).not.toContain('Still working on it…')
      await act(async () => void vi.advanceTimersByTime(2000))
      expect(host.textContent).toContain('Still working on it…')
      await draw(false)
      expect(host.textContent).not.toContain('Still working on it…')
    } finally {
      vi.useRealTimers()
    }
  })
})
