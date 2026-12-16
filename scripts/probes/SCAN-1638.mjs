// SCAN-1638 probe: a /pricing purchase button no longer drops someone who runs several Spaces on the bare "Spaces you
// run" list. Before, "Claim a Founding Year seat" and every add-on button resolved to '/spaces/operating' with nothing
// carried, the page did not say what was being bought, and each card opened a Space console, so the claim was lost one
// click later (pricing paths audit 2026-12-16, walked signed in on Daniel's account: 9 Spaces).
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`SCAN-1638: ${m}`); process.exit(1) }
const read = (p) => readFileSync(p, 'utf8')
for (const f of ['lib/pricing/founding-links.ts', 'lib/pricing/addon-links.ts']) {
  const src = read(f)
  if (/return '\/spaces\/operating'/.test(src)) fail(`${f} still sends several-Space owners to the bare list`)
  if (!/pickSpaceHref\(/.test(src)) fail(`${f} does not carry the page through pickSpaceHref`)
}
const page = read('app/(main)/spaces/operating/page.tsx')
if (!/readPickSpace\(sp\?\.then\)/.test(page)) fail('"Spaces you run" does not read the ?then= page')
if (!/Pick the Space for \$\{pick\.label\}/.test(page)) fail('"Spaces you run" does not say what the Space is being picked for')
if (!/then \? `\/spaces\/\$\{space\.slug\}\$\{then\}`/.test(page)) fail('the Space cards still open the console instead of the purchase page')
const pick = read('lib/spaces/pick-space.ts')
if (!/const ALLOWED = \/\^/.test(pick)) fail('the ?then= page is not checked against an allow list')
console.log('SCAN-1638: several-Space owners pick a Space and land on the page they were buying from')
