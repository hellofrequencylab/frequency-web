import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// SOURCE CHECK, not a browser test. The two birth chart editors must look a city up through the
// first-party server search. The shared LocationAutocomplete calls an outside place index straight
// from the browser, which would send a birth city off the site.
describe('birth chart editors', () => {
  it.each(['components/team/birth-chart-editor.tsx', 'components/profile/member-chart-editor.tsx'])(
    '%s looks a birth city up through the first-party search',
    (file) => {
      const source = readFileSync(join(process.cwd(), file), 'utf8')
      expect(source).toContain("from '@/components/onesky/birth-city-search'")
      expect(source).not.toContain('location-autocomplete')
      expect(source).not.toContain('@/lib/geocode')
    },
  )
})
