// LIVE-4603: the Fifth Seat tally in the Console. Fails until a staff-only page shows how many confirmed,
// real people hold a place in line, with that number taken from the real class through the tally module
// and never from a row count, with every read going through the one server module, and with the page in
// the Console menu for Site Admin and up.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fail = (m) => { console.error(m); process.exit(1) }
// A rule that is only stated in a comment proves nothing, so code is read with its comments taken out.
const code = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const PAGE = 'app/(main)/admin/fifth-seat/page.tsx'
const written = read(PAGE)
if (!written) fail(`${PAGE} is missing`)
const page = code(written)

// 1. Staff only. The gate runs before anything is read, and the page renders per request.
const gate = page.indexOf("await requireAdmin('admin')")
if (gate < 0) fail('the Fifth Seat Console page is not behind requireAdmin')
for (const call of ['listClassedSeats(', 'countSeatEvents(', 'loadSeatPeople(']) {
  const at = page.indexOf(call)
  if (at < 0) fail(`the page no longer reads through ${call.slice(0, -1)}`)
  if (at < gate) fail(`the page calls ${call.slice(0, -1)} before the admin gate`)
}
if (!/export const dynamic = 'force-dynamic'/.test(page)) fail('the page is not rendered per request')
if (!/<AdminTemplate\b/.test(page)) fail('the page does not compose the Console template')

// 2. Every read goes through lib/fifth-seat/reservations.ts. The page holds no database client and reads
//    no address, and nothing here touches points or rewards.
if (/createAdminClient|@\/lib\/supabase/.test(page)) fail('the page imports a database client; every read belongs in lib/fifth-seat/reservations.ts')
if (/\.email\b/.test(page)) fail('the page reads an email address')

const tally = code(read('lib/fifth-seat/tally.ts'))
if (!tally) fail('lib/fifth-seat/tally.ts is missing')
if (/from '@\/lib\/supabase|server-only|next\/headers|new Date\(\)|Date\.now\(\)/.test(tally)) fail('lib/fifth-seat/tally.ts is no longer pure')
if (/import \{[^}]*\} from '\.\/reservations'/.test(tally)) fail('lib/fifth-seat/tally.ts takes more than types from the server module')
if (/@\/lib\/zaps|@\/lib\/qr\/referral/.test(page + tally)) fail('the tally imports points or referral code')

// 3. The number that counts is the real class alone, worked out in the tally module. The page shows it
//    and does no counting of its own.
if (!/const byClass = tallySeats\(/.test(tally)) fail('the tally no longer counts through tallySeats')
if (!/\breal: byClass\.real,/.test(tally)) fail('the number that counts is no longer the real class alone')
if (!/holdsSeat\(seat\.status\) && countsTowardTest\(seat\.personClass\)/.test(tally)) fail('by day and by inviter no longer count only real people who hold a place')
if (!/tallyFifthSeats\(seats, /.test(page)) fail('the page does not take its numbers from lib/fifth-seat/tally.ts')
if (!/const reading = `\$\{num\(tally\.real\)\} of \$\{num\(target\)\}`/.test(page) || !/<ProgressTrack value=\{tally\.real\} max=\{target\}/.test(page)) {
  fail('the headline number is not the real class from the tally')
}
for (const [pattern, what] of [
  [/seats\.length/, 'a row count'],
  [/personClass\s*[!=]==/, 'a class test of its own'],
  [/status\s*[!=]==/, 'a status test of its own'],
  [/\b(?:holdsSeat|countsTowardTest|tallySeats)\(/, 'the counting rules directly'],
]) {
  if (pattern.test(page)) fail(`the page uses ${what}; every number comes from lib/fifth-seat/tally.ts`)
}
for (const kind of ['staff', 'test', 'system', 'unconfirmed', 'unknown']) {
  if (!new RegExp(`value=\\{num\\(byClass\\.${kind}\\)\\}`).test(page)) fail(`${kind} holders are not shown beside the number`)
}
if (!/\{!signInsRead && \(/.test(page) || !/may be counted here as real/.test(page)) fail('the page does not warn when the sign-in records could not be read')
if (!/<Suspense fallback=\{null\}>\s*<CutoffRead cutoff=\{/.test(page)) fail('the read at a cut-off is not rendered in its own Suspense')
if (/[—–]/.test(written)) fail('the page copy has an em or en dash')
if (/#[0-9a-fA-F]{6}\b/.test(written)) fail('the page hardcodes a colour')

// 4. The proofs: the arithmetic on its own, and the page rendered with its reads stubbed.
const PROOFS = {
  'lib/fifth-seat/tally.test.ts': ['show a count of 1', 'shows it in let go', 'unknown and does not count them', 'not the next UTC day', 'with one row for no link'],
  'app/(main)/admin/fifth-seat/page.test.tsx': ['shows a count of 1 for one real, one staff, one test and one unconfirmed reservation', 'reads nothing when the gate refuses', 'never prints an address', 'rather than show a zero'],
}
for (const [file, proofs] of Object.entries(PROOFS)) {
  const tests = read(file)
  for (const proof of proofs) if (!tests.includes(proof)) fail(`${file} lost the proof: ${proof}`)
}

// 5. The menu: one leaf, Site Admin and up with no staff domain, under Business, and a known route.
const studio = code(read('lib/nav/studio.ts'))
const LEAF = "{ id: 'fifth-seat', href: '/admin/fifth-seat', label: 'Fifth Seat',"
if (studio.split(LEAF).length !== 2) fail('the Console menu does not carry exactly one Fifth Seat leaf')
const from = studio.indexOf(LEAF)
const next = studio.indexOf("{ id: '", from + LEAF.length)
const leaf = studio.slice(from, next < 0 ? undefined : next)
if (!/\bmin: 'admin',/.test(leaf)) fail("the Fifth Seat leaf is not min: 'admin'")
if (/staffDomain/.test(leaf)) fail('the Fifth Seat leaf admits a staff domain; the page is Site Admin and up only')
if (!/heading: 'Business', leaves: \[[^\]]*\{ leaf: 'fifth-seat' \}/.test(studio)) fail('Fifth Seat is not under the Business group')
if (!read('lib/security/member-routes.generated.ts').includes('"^/admin/fifth-seat$"')) fail('the member route list lacks /admin/fifth-seat')
console.log('ok')
