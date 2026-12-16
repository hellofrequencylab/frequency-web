import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { SHEAR_CSS } from './shear-css'

// LIVE-3910: the Book page's services are the shared booking picker's kit cards in the app's sans. They carry stable
// hooks, and the Shear theme dresses them as its own cards: display serif names and the clay price of every menu.
describe('the Book page wears the Shear theme (LIVE-3910)', () => {
  it('marks each service card, name, length and note', () => {
    const src = readFileSync('components/spaces/booking-service-member.tsx', 'utf8')
    for (const hook of ['data-service-card', 'data-service-name', 'data-service-length', 'data-service-note', 'data-service-price']) expect(src).toContain(hook)
  })
  it('sets the names in the display serif and the prices in clay', () => {
    expect(SHEAR_CSS).toMatch(/\[data-service-name\]\{font-family:var\(--shk-font-display\)/)
    expect(SHEAR_CSS).toMatch(/\[data-service-card\] \[data-service-price\]\{font-family:var\(--shk-font-display\)[^}]*color:var\(--shk-clay\)/)
    // LIVE-3917: the boxed card is the flat list only; menu rows and the lead card dress themselves.
    expect(SHEAR_CSS).toMatch(/\[data-service-card\]:not\(\[data-service-row\]\):not\(\[data-book-lead-card\]\)\{background-color:var\(--shk-surface\)/)
  })
})
