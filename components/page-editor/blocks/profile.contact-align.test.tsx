// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { SpaceContactBlock } from './profile'

// A centred Contact + hours block kept its icons on the left on a phone (LIVE-4625, found by the LIVE-2573 pass).
// Each row was a block-level flex box, and a flex box ignores the section's text-align. Each row is now a plain
// block holding one inline-flex line (icon + text), so the line is placed by the section's own alignment.
describe('SpaceContactBlock rows follow the section alignment', () => {
  const html = renderToStaticMarkup(
    <div style={{ textAlign: 'center' }}>
      <SpaceContactBlock heading="Contact" address="1 Main St" hours="Mon to Fri, 9 to 5" phone="555 0100" email="hi@example.com" />
    </div>,
  )
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const rows = Array.from(doc.querySelectorAll('li[data-el]'))

  it('draws one row per filled field', () => {
    expect(rows.map((r) => r.getAttribute('data-el'))).toEqual(['address', 'hours', 'phone', 'email'])
  })

  it('never makes the row itself a flex or grid box, so text-align reaches it', () => {
    for (const row of rows) expect(row.className.split(/\s+/)).not.toContain('flex')
    for (const row of rows) expect(row.className).not.toMatch(/(^|\s)(inline-flex|grid)(\s|$)/)
  })

  it('keeps the icon beside its text in one inline-flex line inside each row', () => {
    for (const row of rows) {
      const line = row.querySelector(':scope > [data-contact-row]')
      expect(line?.className).toMatch(/(^|\s)inline-flex(\s|$)/)
      expect(line?.className).toMatch(/(^|\s)max-w-full(\s|$)/)
      expect(line?.querySelector('svg')).toBeTruthy()
    }
  })
})
