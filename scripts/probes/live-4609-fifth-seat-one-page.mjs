// LIVE-4609: the Fifth Seat is one simple library page (ADR-2031). Fails while the four Ownership chapters
// exist or their links do not land on /build/founding, while the page reads the earlier draft or loses a
// section, while a per-share picker or the business bundle calculator is back, or while the library lists
// the program more than once. It reads sources only: the words live in platform_settings.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fail = (m) => { console.error(`LIVE-4609: ${m}`); process.exit(1) }
const dir = 'app/(brief)/build/founding'

if (existsSync('app/(brief)/build/ownership')) fail('the Ownership chapters still exist')
const config = read('next.config.ts')
for (const source of ["'/build/ownership'", "'/build/ownership/:path*'"]) {
  if (!config.includes(`source: ${source}, destination: '/build/founding'`)) fail(`${source} does not redirect to /build/founding`)
}

const proposal = read(`${dir}/proposal.ts`)
if (!proposal.includes("getPlatformSetting('build_founding_v2'")) fail('the page does not read build_founding_v2')
if (!/seats: z\.array\(card\)\.length\(5\)/.test(proposal)) fail('the board is not exactly five seats')
if (/plans:/.test(proposal)) fail('the business bundle is still in the draft shape')

const page = read(`${dir}/page.tsx`)
if (!page.includes('What if we owned <em className="bl-iri-text">Frequency together?</em>')) fail('the page no longer opens with "What if we owned Frequency together?"')
const order = ['id="how"', 'id="first-500"', 'id="board"', 'id="money"', 'id="launch"', 'id="questions"']
const at = order.map((id) => page.indexOf(id))
if (at.some((i) => i < 0)) fail(`a section is missing: ${order.filter((_, i) => at[i] < 0).join(', ')}`)
if (at.some((i, n) => n && i < at[n - 1])) fail('the sections are out of order')
if (/\b(Personal|Business)\b/.test(page) || /export function (Personal|Business)/.test(read(`${dir}/calculators.tsx`))) fail('a per-share or business calculator is back')
if (/Frequency-Ownership-Plan\.pdf/.test(page)) fail('the page still links the earlier PDF')

const pages = read('app/(brief)/build/build-pages.ts')
if (/ownership\/chapters|ownershipChapters|'\/build\/ownership/.test(pages)) fail('build-pages.ts still lists Ownership chapters')
if ((pages.match(/title: 'The Fifth Seat'/g) ?? []).length !== 1) fail('the library does not list the Fifth Seat exactly once')
if (/'\/build\/ownership/.test(read('lib/how/brief-events.ts'))) fail('PRIVATE_PAGES still lists Ownership routes')
console.log('LIVE-4609: the Fifth Seat is one page')
