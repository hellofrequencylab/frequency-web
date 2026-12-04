// LIVE-3095 (Daniel 2026-12-04 theme audit): /themes counted Bold and Wildheart at 2/4 surfaces while their shared detail page
// badged all four Ready. Every theme page badge now reads the manifest (themeSurfaceStatus), and the manifests say what shipped:
// Bold and Wildheart's Spotlight layouts (LIVE-2357) and kit email set (LIVE-2359) are held by the four-part guard.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-3095 open: ${m}`); process.exit(1) }
const page = readFileSync('components/frequency/site/pages/themes/frequency-theme-feature.tsx', 'utf8')
if (/className="nwf-st ready">Ready</.test(page) || !/themeSurfaceStatus\(theme,/.test(page)) fail('the shared theme page hard-codes Ready instead of reading the manifest')
if (/site: 'ready', spotlight: 'ready', space: 'ready', email: 'ready'/.test(readFileSync('components/frequency/site/pages/themes/frequency-new-world.tsx', 'utf8'))) fail('the New World page hard-codes its badges')
const layouts = readFileSync('lib/spotlight/layouts.ts', 'utf8')
const emails = readFileSync('lib/email-samples/catalog.ts', 'utf8')
for (const id of ['bold', 'wildheart']) {
  const m = JSON.parse(readFileSync(`lib/themes/manifests/${id}.manifest.json`, 'utf8'))
  const status = Object.fromEntries(m.library.surfaces.map((s) => [s.id, s.status]))
  const shipped = { spotlight: layouts.includes(`${id}-kit:`), email: emails.includes(`...houseKitSamples('${id}')`) }
  for (const s of ['spotlight', 'email']) if ((status[s] === 'ready') !== shipped[s]) fail(`${id} ${s} says ${status[s]} but shipped=${shipped[s]}`)
}
console.log('LIVE-3095 ok: theme page badges read the manifest, and Bold and Wildheart say what shipped.')
