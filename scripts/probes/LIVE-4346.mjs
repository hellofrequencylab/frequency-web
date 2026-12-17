#!/usr/bin/env node
// LIVE-4346: the Day and Night chips on a theme page carry that theme's own words. Celestial showed Travel's "Paper and sea" and
// "Dusk at the water" because the preview had them written in.
import { readFileSync } from 'node:fs'

const fail = []
const data = readFileSync('lib/themes/theme-feature-data.ts', 'utf8')
const preview = readFileSync('components/frequency/site/pages/themes/theme-feature-preview.tsx', 'utf8')
if (/Paper and sea|Dusk at the water/.test(preview)) fail.push("the preview still writes Travel's register words for every theme")
const cel = data.slice(data.indexOf("  celestial: {"))
if (!/registerNotes: \['[^']+', '[^']+'\]/.test(cel.slice(0, cel.indexOf('\n  },')))) fail.push('Celestial has no Day and Night notes of its own')
if (fail.length) {
  console.error(`LIVE-4346 FAIL:\n  ${fail.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-4346 ok: each theme names its own Day and Night')
