// Every screen of a wizard that can save must be able to say so (LIVE-4798). The first screen of the
// Practice wizard saved a draft and sat silent for 24 seconds, because only its later steps passed the line on.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const WIZARDS = [
  'components/studio/practice/practice-spark.tsx',
  'components/journey/v2/journey-spark.tsx',
  'components/circles/builder/circle-wizard.tsx',
  'components/hunts/trail-spark.tsx',
]

describe('wizard screens pass on the saved line', () => {
  it.each(WIZARDS)('%s', (file) => {
    const src = readFileSync(file, 'utf8')
    const screens = src.match(/<SparkShell\n/g)?.length ?? 0
    expect(screens).toBeGreaterThan(0)
    expect(src.match(/progress=\{progress\}/g)?.length).toBe(screens)
  })
})
