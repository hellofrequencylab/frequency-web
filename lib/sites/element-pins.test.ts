import { describe, expect, it } from 'vitest'
import { cleanElementPin, cleanElementPins, sectionPinCss } from './element-pins'

describe('pinned layer (LIVE-2600 phase 3)', () => {
  it('cleans a pin to a known anchor and in-range offsets', () => {
    expect(cleanElementPin({ anchor: 'top-right', x: 200, y: -4 })).toEqual({ anchor: 'top-right', x: 90, y: 0 })
    expect(cleanElementPin({ anchor: 'center', x: -80, y: 12.34 })).toEqual({ anchor: 'center', x: -50, y: 12.3 })
    expect(cleanElementPin({ anchor: 'middle', x: 0, y: 0 })).toBeNull()
  })
  it('keeps named pins only', () => {
    expect(cleanElementPins({ badge: { anchor: 'top', x: 0, y: 4 }, '0.1': { anchor: 'top', x: 0, y: 0 } })).toEqual({ badge: { anchor: 'top', x: 0, y: 4 } })
    expect(cleanElementPins({})).toBeUndefined()
  })
  it('draws nothing for a section with no pins', () => {
    expect(sectionPinCss('.s.s', {})).toBe('')
  })
  it('anchors a corner pin with an inward offset from 601px up', () => {
    const css = sectionPinCss('.s.s', { desktop: { pins: { badge: { anchor: 'bottom-right', x: 4, y: 6 } } } })
    expect(css).toBe('@media(min-width:601px){.s.s{position:relative}.s.s [data-el="badge"]{position:absolute;right:4%;bottom:6%;transform:none;z-index:2;margin:0;max-width:calc(100% - 4%);grid-column:auto;grid-row:auto}}')
  })
  it('centres on a middle anchor and pins on a phone only where set', () => {
    const css = sectionPinCss('.s.s', { desktop: { pins: { badge: { anchor: 'top', x: 0, y: 2 } } }, phone: { pins: { badge: { anchor: 'center', x: 0, y: 0 } } } })
    expect(css).toContain('left:calc(50% + 0%);top:2%;transform:translateX(-50%)')
    expect(css).toContain('@media(max-width:600px){.s.s{position:relative}.s.s [data-el="badge"]{position:absolute;left:calc(50% + 0%);top:calc(50% + 0%);transform:translate(-50%,-50%)')
  })
})
