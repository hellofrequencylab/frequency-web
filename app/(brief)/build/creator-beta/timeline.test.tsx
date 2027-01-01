// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Plan } from './plan'
import { Timeline } from './timeline'

it('filters the calendar and preserves an expanded week when returning to the full plan', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const el = document.createElement('div')
  document.body.append(el)
  const root = createRoot(el)
  const months: Plan['months'] = ['Jan', 'Feb', 'Mar'].map((label, i) => ({
    label, lead: 'Intro', gate: 'Decision', title: label,
    weeks: Array.from({ length: i === 2 ? 5 : 4 }, (_, n) => [label + n, 'Test title', 'Task', 'Review', 'Goal']),
  }))
  try {
    await act(async () => root.render(<Timeline months={months} />))
    const buttons = el.querySelectorAll('button')
    const visible = () => el.querySelectorAll<HTMLDetailsElement>('.cb-month:not([hidden]) details')
    expect(visible()).toHaveLength(13)
    await act(async () => buttons[2].click())
    expect(buttons[2].getAttribute('aria-pressed')).toBe('true')
    expect(visible()).toHaveLength(5)
    expect(visible()[0].textContent).toContain('Week 09')
    visible()[2].querySelector('summary')!.click()
    await act(async () => buttons[3].click())
    expect(visible()[10].open).toBe(true)
  } finally {
    await act(async () => root.unmount())
    el.remove()
    vi.unstubAllGlobals()
  }
})
