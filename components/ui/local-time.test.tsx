// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { LocalTime } from './local-time'

const ISO = '2026-12-22T21:30:00.000Z'

describe('LocalTime', () => {
  it('at rest on the server says UTC, so the first paint is never a silent wrong hour', () => {
    expect(renderToStaticMarkup(<LocalTime iso={ISO} />)).toContain('Dec 22, 2026, 9:30 PM UTC')
  })

  it("shows the reader's own clock once it runs in the browser", async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const host = document.createElement('div')
    const root = createRoot(host)
    await act(async () => root.render(<LocalTime iso={ISO} />))
    const own = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(ISO))
    expect(host.textContent).toBe(own)
    expect(host.querySelector('time')?.getAttribute('datetime')).toBe(ISO)
    await act(async () => root.unmount())
  })

  it('draws nothing for an empty date', () => {
    expect(renderToStaticMarkup(<LocalTime iso="" />)).toBe('')
  })

  it('draws nothing for an invalid date, never "Invalid Date"', () => {
    expect(renderToStaticMarkup(<LocalTime iso="soon" />)).toBe('')
  })
})
