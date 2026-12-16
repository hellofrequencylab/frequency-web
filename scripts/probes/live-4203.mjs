// LIVE-4203: a theme page's starter kits are plain cards with ONE start button under the grid.
// Before, every kit card was a link to the same builder URL (/themes/bold had 17 links that did one thing).
import { readFileSync } from 'node:fs'

const DIR = 'components/frequency/site/pages/themes/'
const FILES = {
  'frequency-theme-feature.tsx': 'nwf-card',
  'frequency-designer.tsx': 'df-kit',
  'frequency-network.tsx': 'nf-kit',
  'frequency-new-world.tsx': 'nwf-kit',
  'frequency-temple.tsx': 'tf-kit',
  'frequency-theme-kit.tsx': 'tg-card',
}
const fails = []
for (const [file, card] of Object.entries(FILES)) {
  const src = readFileSync(DIR + file, 'utf8')
  const at = src.indexOf('id="kits"')
  if (at < 0) { fails.push(`${file}: no id="kits" section`); continue }
  const section = src.slice(at, src.indexOf('</section>', at))
  if (new RegExp(`<(a|Link)[^>]*className="${card}"`).test(section)) fails.push(`${file}: kit cards are still links`)
  if (/Start with this kit/.test(section)) fails.push(`${file}: a per-card start link remains`)
  const ctas = section.match(/className="btn fq-iri-btn"/g)?.length ?? 0
  if (ctas !== 1) fails.push(`${file}: expected one start button under the kits, found ${ctas}`)
}
if (fails.length) {
  console.error('LIVE-4203 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4203: kit cards are plain cards with one start button on every theme page')
