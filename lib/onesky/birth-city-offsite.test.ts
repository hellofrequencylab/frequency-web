import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// SOURCE CHECK, not a browser test. Path B checkpoint 4 asked for the Team birth chart editor to stop
// sending a birth city from the browser to the outside place index (photon.komoot.io). That swap is
// already in the tree; components/team/birth-chart-editor.test.ts pins the two editors. This pins
// the rest of the picture so it cannot drift back:
//   1. no screen that takes birth data reaches the outside index from the browser;
//   2. the one module that does ask it is server-only;
//   3. the Content-Security-Policy still lists the index, in BOTH places it is written, because other
//      screens (event venues, Circle and Space locations, the join flow) still search it from the
//      browser through lib/geocode.ts. Removing the entry would break those; it is not a leftover.

const ROOT = process.cwd()
const read = (file: string) => readFileSync(join(ROOT, file), 'utf8')
function walk(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`
    return entry.isDirectory() ? walk(path) : [path]
  })
}
const source = (file: string) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file)

const BIRTH_SCREENS = [
  ...walk('components/onesky'),
  ...walk('app/(main)/apps/onesky'),
  ...walk('app/(main)/spaces/[slug]/onesky'),
  'components/team/birth-chart-editor.tsx',
  'components/profile/member-chart-editor.tsx',
  'app/(main)/team/birth-actions.ts',
].filter(source)

describe('a birth city never leaves the site from the browser', () => {
  it('looks at a real set of files', () => {
    expect(BIRTH_SCREENS.length).toBeGreaterThan(8)
  })

  it.each(BIRTH_SCREENS)('%s does not reach the outside place index', (file) => {
    const text = read(file)
    expect(text).not.toMatch(/photon\.komoot|nominatim|maps\.googleapis/)
    expect(text).not.toMatch(/from '@\/lib\/geocode'/)
    expect(text).not.toMatch(/location-autocomplete|venue-autocomplete/)
  })

  it('the only module that asks the outside index for a birth city is server-only', () => {
    const text = read('lib/onesky/birth-city-search.ts')
    expect(text.startsWith("import 'server-only'")).toBe(true)
    expect(text).toContain('https://photon.komoot.io/api/')
    // A client file may import its types and nothing else.
    for (const file of BIRTH_SCREENS.filter((f) => read(f).startsWith("'use client'"))) {
      for (const line of read(file).split('\n').filter((l) => l.includes("'@/lib/onesky/birth-city-search'"))) {
        expect(line, file).toMatch(/^import type /)
      }
    }
  })

  it('the policy keeps the index for the screens that still search it from the browser', () => {
    const browserCallers = [...walk('components'), ...walk('app')].filter(source)
      .filter((f) => /import \{[^}]*\b(searchPlaces|searchVenues|reversePlace)\b[^}]*\} from '@\/lib\/geocode'/.test(read(f)))
    expect(browserCallers.length).toBeGreaterThan(0)
    expect(read('lib/geocode.ts')).toContain('https://photon.komoot.io/')
    for (const policy of ['next.config.ts', 'lib/security/csp-nonce.ts']) {
      const connect = read(policy).split('\n').filter((l) => /["'`]connect-src /.test(l))
      expect(connect.length, policy).toBeGreaterThan(0)
      for (const line of connect) expect(line, policy).toContain('https://photon.komoot.io')
    }
  })
})
