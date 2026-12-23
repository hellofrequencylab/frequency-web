import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Path A's allowance answer 8 ("Printing"): Daniel owns print prices, Path A maintains
// lib/member-cards/print-eligibility.ts, and Membership Card and Device Studio only READ that answer
// (importing it to show its answer is reading; retyping a number is not).
// This pins that no Membership Card or Device Studio file carries a print price of its own: no dollar
// amount in its words and no cents constant in its code. A source scan, nothing is rendered or charged.

const ROOT = join(__dirname, '..', '..')
/** Membership Card and Device Studio, as files. print-eligibility.ts itself is Path A's and is the one source. */
const OURS = [
  'lib/member-cards',
  'lib/devices',
  'lib/device',
  'lib/cards',
  'components/member-cards',
  'components/spaces/loyalty/cyberunicorn-console.tsx',
  'components/spaces/loyalty/scanner-panel.tsx',
  'components/spaces/checkin-nfc-writer.tsx',
  'app/(main)/admin/cyberunicorn',
  'app/(main)/crew/card',
  'app/(main)/apps/membership-card',
  'app/c',
  'app/card',
]
const THE_SOURCE = 'lib/member-cards/print-eligibility.ts'

function files(path: string): string[] {
  const full = join(ROOT, path)
  if (!existsSync(full)) return []
  if (/\.tsx?$/.test(path)) return [path]
  return readdirSync(full, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(path, entry.name)) : [join(path, entry.name)])
}

const sources = OURS.flatMap(files).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && f !== THE_SOURCE)

describe('print prices have one source', () => {
  it('scans the Membership Card and Device Studio files, and the one source exists', () => {
    expect(sources.length).toBeGreaterThan(40)
    expect(sources).toContain('components/spaces/loyalty/cyberunicorn-console.tsx')
    expect(readFileSync(join(ROOT, THE_SOURCE), 'utf8')).toContain('CREW_CARD_THRESHOLD_CENTS')
  })

  it('none of them states a dollar amount', () => {
    // A dollar sign followed by a digit, outside a regular-expression replacement such as '$1***'.
    const priced = sources.filter((f) => /\$\d/.test(readFileSync(join(ROOT, f), 'utf8').replace(/'\$\d\*+'/g, '')))
    expect(priced).toEqual([])
  })

  it('none of them defines or computes a price in cents', () => {
    const priced = sources.filter((f) => /_CENTS\b|priceCents|PriceCents|price_cents|amount_cents/.test(readFileSync(join(ROOT, f), 'utf8')))
    expect(priced).toEqual([])
  })
})
