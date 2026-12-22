// LIVE-4600: the Fifth Seat reservation page. Fails until /fifth-seat is a marketing kit page that asks
// lib/fifth-seat who may see it and answers "not found" in the head and in the body when the answer is
// closed, with a real 404 status (no loading file at or above the route), asks search engines to leave it
// alone and sits in no index, takes nothing from the browser but the personal link's code, has its shared
// card styles, and until no file the page is built from says a word the page may never say or reaches for
// the code that rewards an invite.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fail = (m) => { console.error(m); process.exit(1) }
// A note about a rule must not break the rule, so comments go first. A `//` after a colon is an address.
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:\\])\/\/.*$/gm, '$1')

// ── 1. The route: one read, a closed page answered before anything else, one kit component ──────────
const ROUTE = 'app/fifth-seat/page.tsx'
const KIT = 'components/frequency/site/pages/fifth-seat/frequency-fifth-seat.tsx'
const page = code(read(ROUTE))
if (!page) fail(`${ROUTE} is missing`)
if (!/loadFifthSeatPage\(\s*\{\s*by\b/.test(page)) fail('the route does not ask loadFifthSeatPage({ by }) who may see the page')
const CLOSED = /\.access === 'closed'\)\s*notFound\(\)/
const bodyAt = page.search(/export default (async )?function\b/)
if (bodyAt < 0) fail('the route has no default export')
const body = page.slice(bodyAt)
const closedAt = body.search(CLOSED)
if (closedAt < 0) fail('the route does not answer notFound() when the page is closed')
if (!body.includes('<FrequencyFifthSeat')) fail('the route does not render the kit component FrequencyFifthSeat')
for (const later of ['after(', '<FrequencyFifthSeat']) {
  const at = body.indexOf(later)
  if (at >= 0 && at < closedAt) fail(`the route reaches ${later} before it has answered a closed page`)
}
if (!page.includes(`from '@/${KIT.replace(/\.tsx$/, '')}'`)) fail(`the route does not import its body from ${KIT}`)

// ── 1b. A closed page is a real 404, the answer an address with no route gets ───────────────────────
// A loading file wraps the page beneath it in a Suspense boundary, and a response that has started to
// stream keeps its 200 status: notFound() then prints "Page not found" on a page that answered 200, which
// tells a stranger who compares status codes that the address exists. So no loading file may sit in the
// route's own folder or in any folder above it, a route group included (a group adds no segment to the
// address, and its loading file would wrap this page all the same).
const ROUTE_DIR = ROUTE.slice(0, ROUTE.lastIndexOf('/'))
for (let dir = ROUTE_DIR; dir && dir !== '.'; dir = dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : '') {
  for (const name of ['loading.tsx', 'loading.ts', 'loading.jsx', 'loading.js']) {
    if (existsSync(join(dir, name))) fail(`${join(dir, name)} wraps ${ROUTE} in a Suspense boundary, so a closed page would answer 200 where a 404 belongs`)
  }
}
// The closed answer is the site's own not-found in the site's own shell, with the one shared head.
const NOT_FOUND = join(ROUTE_DIR, 'not-found.tsx')
const notFoundFile = code(read(NOT_FOUND))
if (!notFoundFile) fail(`${NOT_FOUND} is missing: a closed page must answer with a not-found file beside the route`)
if (!/export const metadata = NOT_FOUND_METADATA\b/.test(notFoundFile)) fail(`${NOT_FOUND} does not export NOT_FOUND_METADATA as its head`)
if (!notFoundFile.includes('<SiteNotFound')) fail(`${NOT_FOUND} does not render the website's own not-found, the body an address with no route gets`)
if (/fifth|seat(?!-)|reserv/i.test(notFoundFile.replace(/from '[^']*'/g, ''))) fail(`${NOT_FOUND} says something about the page it stands in for`)
const LAYOUT = join(ROUTE_DIR, 'layout.tsx')
if (!code(read(LAYOUT)).includes('<SiteShell')) fail(`${LAYOUT} is missing or does not render the site shell`)

// ── 2. The head: never indexed, and silent about the page when it is closed ─────────────────────────
// Next resolves a page's metadata apart from the page, so a fixed `metadata` object would put this page's
// title on the closed answer. A notFound() thrown from generateMetadata is what swaps in the not-found head.
if (/export const metadata\b/.test(page)) fail('a fixed metadata object would name the page on its closed answer: build the head in generateMetadata')
const headAt = page.search(/export async function generateMetadata\b/)
if (headAt < 0) fail('the route has no generateMetadata')
const head = page.slice(headAt, page.indexOf('\n}\n', headAt) + 2)
const describedAt = head.search(/\breturn\s*\{/)
const headClosedAt = head.search(CLOSED)
if (describedAt < 0) fail('generateMetadata no longer hands back a head for this probe to read')
if (headClosedAt < 0 || headClosedAt > describedAt) fail('generateMetadata describes the page before it has answered a closed one')
if (!/robots:\s*\{\s*index:\s*false,\s*follow:\s*false\s*\}/.test(head)) fail('the page head does not carry robots: { index: false, follow: false }')
for (const own of ['openGraph:', 'twitter:']) {
  if (!head.includes(own)) fail(`the page head sets no ${own.slice(0, -1)} of its own, so a shared link would carry the home page's card`)
}
const kit = code(read(KIT))
if (!kit) fail(`${KIT} is missing`)
if (/ld\+json|JsonLd/.test(page + kit)) fail('the page describes itself to search engines with structured data')

// ── 3. Out of every index, and listed with its reason where the SEO gate looks ──────────────────────
const excluded = read('scripts/check-seo.mjs').match(/\[\s*'\/fifth-seat'\s*,\s*'([^']*)'\s*\]/)
if (!excluded) fail("scripts/check-seo.mjs does not list '/fifth-seat' among its excluded pages")
if (excluded[1].trim().length < 20) fail("the '/fifth-seat' entry in scripts/check-seo.mjs gives no reason")
// The public address only: the Console page lives at /admin/fifth-seat, and a staff menu may name that one.
const PUBLIC_PATH = /(?<!\/admin)\/fifth-seat(?![\w-])/
const INDEXES = ['app/sitemap.ts', 'app/llms.txt/route.ts', 'app/llms-full.txt/route.ts']
for (const file of INDEXES) {
  if (!existsSync(file)) fail(`${file} has moved: point this probe at the file that took its place`)
}
const menus = ['app/robots.ts', 'lib/frequency/site-nav.ts']
if (existsSync('lib/nav')) {
  for (const name of readdirSync('lib/nav')) if (/\.tsx?$/.test(name) && !/\.test\./.test(name)) menus.push(join('lib/nav', name))
}
for (const file of [...INDEXES, ...menus]) {
  const src = code(read(file))
  const named = PUBLIC_PATH.test(src) || (!file.startsWith('lib/nav/') && src.includes('FIFTH_SEAT_PATH'))
  if (named) fail(`${file} names the Fifth Seat page: it is reached by a personal link and by nothing else`)
}

// ── 4 and 5. Every file the page is built from ──────────────────────────────────────────────────────
// Both folders are read whole, because other files land in them. A test is not part of the page: it is
// never shown to anyone, and a test may name a banned word to prove the page does not say it.
const FOLDERS = [ROUTE_DIR, 'components/frequency/site/pages/fifth-seat']
const files = []
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const name = entry.name
    const path = join(dir, name)
    if (entry.isDirectory()) walk(path)
    else if (!/\.(test|spec)\.[cm]?[jt]sx?$/.test(name)) files.push(path)
  }
}
for (const dir of FOLDERS) if (existsSync(dir)) walk(dir)

// Five of the six words are flagged wherever they sit, inside a longer word too. The sixth is also a word
// of the language these files are written in, so the bare keyword is let through and only a sentence is
// caught: any ending (-s, -ed, -ing), a capital letter, or the bare word straight after another word, a
// quote or a tag. Code never puts it in any of those places (`else` and `do` are the two words that may
// come before the keyword).
const STEMS = /invest|dividend|equity|profit|shareholder|first\s+well/i
const sixthWord = (src) => {
  const ending = src.match(/\breturn(?:s|ed|ing)\b/i)
  if (ending) return ending[0]
  const capital = src.match(/\b(?!return\b)[Rr][Ee][Tt][Uu][Rr][Nn]\b/)
  if (capital) return capital[0]
  for (const m of src.matchAll(/\b([A-Za-z]+)[ \t]+return\b/g)) {
    if (m[1] !== 'else' && m[1] !== 'do') return m[0]
  }
  const quoted = src.match(/['"`>][ \t]*return\b/)
  return quoted ? quoted[0] : null
}
const REWARDS = /lib\/zaps|lib\/qr\/referral|lib\/attribution|fq_ref|REF_COOKIE|getReferrer/
for (const file of files) {
  const src = code(readFileSync(file, 'utf8'))
  const word = src.match(STEMS)?.[0] ?? sixthWord(src)
  if (word) fail(`${file} says "${word.trim()}": a word the Fifth Seat page may never use`)
  const reward = src.match(REWARDS)
  if (reward) fail(`${file} reaches for ${reward[0]}: nobody earns anything for an invite, and this page never reads the referral cookie`)
  // The page view is the one Fifth Seat event an ad pixel may be handed, and an event's props travel with
  // it. So these files send that event bare, and no other: who holds a seat or opened a link stays ours.
  for (const [, name, next] of src.matchAll(/\btrack(?:Client)?\(\s*['"`](fifthseat\.[\w.]*)['"`]\s*(.)/g)) {
    if (name !== 'fifthseat.viewed' || next !== ')') fail(`${file} sends ${name} with more than its name, or an event that is not the page view: nothing about the person may ride on an event a pixel can be handed`)
  }
}
if (/^\s*['"]use client['"]/m.test(kit)) fail(`${KIT} must stay a Server Component: it renders the four blocks other files own`)
for (const block of ['<InvitedBy', '<SitNextToMe', '<SeatCounter', '<SatNextToYou']) {
  if (!kit.includes(block)) fail(`${KIT} no longer renders ${block}>`)
}
if (!kit.includes('href={data.joinHref}')) fail(`${KIT} no longer sends a signed-out visitor to data.joinHref`)

// ── The two buttons take one thing from the browser: the code of the link the page was opened on ────
const ACTIONS = join(ROUTE_DIR, 'actions.ts')
const actions = code(read(ACTIONS))
if (!/^\s*'use server'/.test(actions)) fail(`${ACTIONS} is missing or is not a server actions file`)
for (const call of ['reserveForViewer({ by })', 'releaseForViewer()', 'rateLimitOk(']) {
  if (!actions.includes(call)) fail(`${ACTIONS} does not call ${call}`)
}
for (const [, params] of actions.matchAll(/export async function \w+\(([^)]*)\)/g)) {
  if (params.trim() !== 'formData: FormData') fail(`${ACTIONS} has a button that takes more than the form: (${params.trim()})`)
}
const reads = [...actions.matchAll(/formData\s*\.\s*\w+\s*\([^)]*\)/g)].map((m) => m[0].replace(/\s+/g, ''))
const strangers = reads.filter((call) => call !== "formData.get('by')")
if (!reads.length || strangers.length) fail(`${ACTIONS} must read the field "by" and nothing else from the browser; found: ${strangers.join(', ') || 'no read of "by"'}`)

// ── Every way back to the page marks it changed first ────────────────────────────────────────────
// A browser that is already on the page's address keeps showing it as it was before the press unless the
// page is marked changed before the person is sent back. Seen in a real browser before this rule: the
// seat was saved in the record and the page still offered the Reserve button.
const back = actions.match(/function backToThePage\([^)]*\): never \{([\s\S]*?)\n\}/)?.[1] ?? ''
if (!/revalidatePath\(FIFTH_SEAT_PATH\)\s*\n\s*redirect\(seatPagePath\(to\)\)/.test(back)) {
  fail(`${ACTIONS}: backToThePage must mark the page changed (revalidatePath) and then send the person back`)
}
if ((actions.match(/\bredirect\(seatPagePath\(/g) ?? []).length !== 1) {
  fail(`${ACTIONS} sends a person back to the page without marking it changed first: only backToThePage may call redirect(seatPagePath(...))`)
}
if (!read(join(ROUTE_DIR, 'actions.test.ts')).includes('is marked changed before every way back to it')) {
  fail(`${ROUTE_DIR}/actions.test.ts lost the proof that the page is marked changed before a press comes back to it`)
}

// ── The card styles the four blocks lean on live in one sheet beside the page, and the core theme is left alone ──
const KIT_FOLDER = 'components/frequency/site/pages/fifth-seat'
const SHEET = `${KIT_FOLDER}/fifth-seat.css`
const sheet = read(SHEET)
for (const name of ['card', 'card-title', 'card-note', 'people', 'person', 'avatar', 'link', 'actions', 'qr', 'count', 'count-label']) {
  if (!new RegExp(`\\.fst-${name}\\s*[{,]`).test(sheet)) fail(`${SHEET} has no rule for .fst-${name}`)
}
// Every rule in the sheet names an fst- class and nothing else, so it cannot restyle another page.
for (const rule of sheet.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)) {
  const selector = rule[1].trim()
  if (selector && !/\.fst-[a-z0-9-]+/.test(selector)) fail(`${SHEET} has a rule that names no fst- class: ${selector}`)
}
if (!new RegExp("import\\s+'\\./fifth-seat\\.css'").test(code(read(`${KIT_FOLDER}/frequency-fifth-seat.tsx`)))) fail(`${KIT_FOLDER}/frequency-fifth-seat.tsx does not load ${SHEET}`)
// The owner's rule: the core Frequency theme is never edited for a page. No sheet in it may carry this page's classes.
const THEME = 'app/themes/frequency'
for (const file of readdirSync(THEME)) {
  if (file.endsWith('.css') && /\.fst-[a-z0-9-]+/.test(read(`${THEME}/${file}`))) fail(`${THEME}/${file} carries a Fifth Seat rule: the page's styles belong in ${SHEET}`)
}
console.log('ok')
