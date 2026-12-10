import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { SITE_THEME_DEFS } from '@/lib/theme/site-style'
import {
  SPACE_LOOKS,
  THEME_SPACE_LOOK,
  pickedSpaceLook,
  readSpaceLook,
  spaceLookAttrs,
  themeSpaceLook,
  withSpaceLook,
} from '@/lib/theme/space-looks'

// ADR-2019: four Space page looks, each a family of themes, drawn only from Frequency's own registers.
const CSS = readFileSync(fileURLToPath(new URL('../../app/themes/frequency/space-page.css', import.meta.url)), 'utf8')

describe('Space page looks', () => {
  it('has exactly four looks', () => {
    expect(SPACE_LOOKS.map((l) => l.id)).toEqual(['bright', 'warm', 'night', 'bold'])
  })

  it('places every website theme in a family, and every family has a theme', () => {
    for (const t of SITE_THEME_DEFS) expect(THEME_SPACE_LOOK[t.id], t.id).toBeTruthy()
    for (const l of SPACE_LOOKS) expect(Object.values(THEME_SPACE_LOOK)).toContain(l.id)
  })

  it('follows the theme until the owner picks, and a pick of the theme look stores nothing', () => {
    const meld = { siteStyle: { theme: 'meld', synced: true } }
    expect(readSpaceLook(meld)).toBe('warm')
    expect(readSpaceLook({})).toBe('bright')
    expect(themeSpaceLook({ megaTheme: { theme: 'cyberwitch' } })).toBe('bold')
    const picked = withSpaceLook(meld, 'night')
    expect(picked.spaceLook).toBe('night')
    expect(readSpaceLook(picked)).toBe('night')
    expect('spaceLook' in withSpaceLook(picked, 'warm')).toBe(false)
    expect('spaceLook' in withSpaceLook(picked, null)).toBe(false)
    expect(withSpaceLook(picked, 'neon').spaceLook).toBe('night')
    expect(pickedSpaceLook({ spaceLook: 'neon' })).toBeNull()
  })

  it('borrows a Frequency night register for the dark looks and keeps the owner fonts', () => {
    expect(spaceLookAttrs('bright')).toEqual({})
    expect(spaceLookAttrs('night')).toMatchObject({ 'data-space-look': 'night', 'data-time': 'night', 'data-night': 'thermal', 'data-space-fonts': 'classic' })
    expect(spaceLookAttrs('bold')).toMatchObject({ 'data-surface': 'stage', 'data-space-fonts': 'menswork' })
    expect(spaceLookAttrs('warm', 'playful')['data-space-fonts']).toBeUndefined()
  })

  it('styles every look but Bright in space-page.css', () => {
    for (const l of SPACE_LOOKS.filter((x) => x.id !== 'bright')) expect(CSS).toContain(`[data-space-look="${l.id}"]`)
  })
})
