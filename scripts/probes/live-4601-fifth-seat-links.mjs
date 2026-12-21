// LIVE-4601: the personal "Sit next to me" links. Fails until a link is a real code for a seat and the lookup
// behind it holds its rules, and fails again the day anything on the Fifth Seat path reaches the member
// referral cookie, Zaps or any other reward code. A link records who sat next to whom and earns nobody anything.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fail = (m) => { console.error(m); process.exit(1) }

/** Every module a file names: `from '…'`, a bare `import '…'`, `import('…')`, `require('…')`, and a module a test mocks. */
const specifiers = (text) =>
  [...text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*|\bvi\.(?:do)?mock\s*\(\s*)(['"])([^'"\n]+)\1/g)].map((m) => m[2])
/** A specifier as a path from the repo root, or null for a package. */
const repoPath = (file, spec) => (spec.startsWith('@/') ? spec.slice(2) : spec.startsWith('.') ? normalize(join(dirname(file), spec)) : null)

// The modules that pay, rank or credit a member, and the two that carry the member referral tag.
const REWARD_CODE = [
  /^lib\/(zaps|gems|gamification|rewards|awards|referral|loyalty|achievements|season-ranks|engagement|entry-points|quests?|streak|practice-streak)(\/|\.|$)/,
  /^lib\/qr\/(referral|public-url)(\.|$)/,
  /^(modules|components)\/qr(\/|$)/,
  /^components\/(gamification|loyalty|quest|zap-toast|reward-live|achievement-toast)(\/|\.|$)/,
]

// 1. Nothing on the Fifth Seat path reaches reward code, and nothing names the member referral cookie.
const FOLDERS = ['lib/fifth-seat', 'app/fifth-seat', 'components/frequency/site/pages/fifth-seat']
const files = []
const walk = (dir) => {
  if (!existsSync(dir)) return
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const name = entry.name
    if (name === 'node_modules' || name.startsWith('.')) continue
    const path = join(dir, name)
    if (entry.isDirectory()) walk(path)
    else if (/\.(ts|tsx|mjs|js|jsx|css|md|json)$/.test(name)) files.push(path)
  }
}
for (const dir of FOLDERS) walk(dir)
if (!files.includes('lib/fifth-seat/invite.ts')) fail('lib/fifth-seat/invite.ts is missing')
for (const file of files) {
  const text = readFileSync(file, 'utf8')
  if (/fq_ref/.test(text)) fail(`${file} names the member referral cookie: a Fifth Seat link never sets or reads it`)
  for (const spec of specifiers(text)) {
    const target = repoPath(file, spec)
    if (target && REWARD_CODE.some((re) => re.test(target))) {
      fail(`${file} imports ${spec}: nothing on the Fifth Seat path may reach Zaps, points, prizes or the member referral code`)
    }
  }
}

// 2. The code on a link is the seat id and nothing else, and it is read back strictly.
const invite = read('lib/fifth-seat/invite.ts')
/** The text of one top-level function, from its signature to its closing brace. */
const fn = (source, name) => {
  const at = source.search(new RegExp(`^export (async )?function ${name}\\(`, 'm'))
  if (at < 0) return ''
  const end = source.indexOf('\n}\n', at)
  return source.slice(at, end < 0 ? undefined : end + 2)
}
const noComments = (text) => text.replace(/\/\/.*$/gm, '')

const codeFor = fn(invite, 'inviteCodeFor')
if (!codeFor.startsWith('export function inviteCodeFor(seatId: string): string {')) fail('inviteCodeFor(seatId) is missing, or takes something other than a seat id')
if (!/Buffer\.from\(\s*seatId\b[\s\S]*?'hex'\s*\)\s*\.toString\(\s*'base64url'\s*\)/.test(codeFor)) fail('the code on a link is not the seat id written as base64url')
if (/handle|email|name|profile/i.test(noComments(codeFor))) fail('the code must come from the seat id alone, never from a handle, a name or an address')

const fromCode = fn(invite, 'seatIdFromInviteCode')
if (!fromCode.includes("typeof code !== 'string'")) fail('seatIdFromInviteCode does not refuse a value that is not text')
if (!/toString\(\s*'base64url'\s*\)\s*!==\s*code\b/.test(fromCode)) fail('seatIdFromInviteCode does not refuse a second spelling of a code (decode, write back, compare)')
if (/\bthrow\b/.test(noComments(fromCode))) fail('seatIdFromInviteCode must answer null for a bad code, never throw')

if (!fn(invite, 'invitePathFor').includes('return `${FIFTH_SEAT_PATH}?by=${inviteCodeFor(seatId)}`')) {
  fail('a personal link must be the page path and the code, with nothing else on it')
}
if (/utm_|[?&](ref|src|source|campaign|via)=/.test(noComments(invite))) fail('a personal link carries no campaign tag and no tracking parameter')

// 3. The lookup answers only for a seat that holds a place in line and a holder who is not suspended,
//    and it never turns a failed read into "no invitation".
const resolve = fn(invite, 'resolveInvite')
for (const [what, re] of [
  ['reads the code strictly before any lookup', /seatIdFromInviteCode\(code\)/],
  ['reads the seat the code names', /await getSeatById\(seatId\)/],
  ['answers nobody for a seat that holds no place in line', /!holdsSeat\(seat\.status\)\)\s*return null/],
  ['reads the holder', /loadSeatPeople\(\[seat\.profileId\]\)/],
  ['answers nobody for a suspended holder', /inviter\.suspended\)\s*return null/],
]) {
  if (!re.test(resolve)) fail(`resolveInvite no longer ${what}`)
}
if (/\bcatch\b/.test(noComments(resolve))) fail('resolveInvite must let a failed read throw: "no invitation" would save the seat with no inviter, for good')

// 4. The proofs are still there, and still run the real code.
const flow = read('lib/fifth-seat/invite-flow.test.ts')
if (!flow) fail('lib/fifth-seat/invite-flow.test.ts is missing')
if (/vi\.(do)?mock\(\s*['"]\.\/(invite|reserve-flow)['"]/.test(flow)) fail('the flow test must run the real invite.ts and the real reserve-flow.ts')
for (const proof of ['the first link wins', 'nobody is their own inviter', 'a link that invites nobody']) {
  if (!flow.includes(proof)) fail(`lib/fifth-seat/invite-flow.test.ts lost the proof: ${proof}`)
}
const unit = read('lib/fifth-seat/invite.test.ts')
for (const proof of ['round-trips every seat id', 'is nobody when the holder is suspended', 'lets a failed read throw']) {
  if (!unit.includes(proof)) fail(`lib/fifth-seat/invite.test.ts lost the proof: ${proof}`)
}
// The code on the card is read back by a decoder there, so "a phone can scan it" is run, not assumed.
const blocks = 'components/frequency/site/pages/fifth-seat/invite-blocks.test.tsx'
if (!read(blocks).includes('reads back as exactly the link')) fail(`${blocks} lost the proof: the code on the card reads back as exactly the link`)

// 5. The two blocks: the card is drawn on the server and says what the link is, and its two buttons
//    report nothing to anyone.
const DIR = 'components/frequency/site/pages/fifth-seat'
const card = read(`${DIR}/sit-next-to-me.tsx`)
const actions = read(`${DIR}/invite-actions.tsx`)
if (!card.includes('className="fst-card"') || !read(`${DIR}/invited-by.tsx`).includes('className="fst-card"')) fail('the two link blocks are still stubs')
if (/^\s*['"]use client['"]/m.test(card)) fail('the link card must stay a Server Component: its code is drawn on the server')
if (!card.includes('{!live && (') || !card.includes('reservations open to everyone')) fail('the card does not say when a link that is not live yet starts working')
if (!card.includes('earns nobody anything')) fail('the card does not say that the link earns nobody anything')
if (!actions.startsWith("'use client'")) fail('the copy and share buttons are not a client component beside the card')
if (specifiers(actions).some((spec) => spec !== 'react')) fail('the copy and share buttons import more than React: they must have no way to report a copy or a share')
if (/\bfetch\s*\(|sendBeacon|XMLHttpRequest|\btrack\s*\(/.test(noComments(actions))) fail('the copy and share buttons must not report a copy or a share')

// 6. The code on the card is the plain link, drawn by plain drawing code. Follow what the renderer imports
//    as far as it goes: no reward module, no database, no request and no event log, so nothing in it can
//    count a scan or credit one.
if (!/renderStyledQrSvg\(url,/.test(card)) fail('the code on the card must be drawn from the plain link itself')
const PLAIN_RENDERERS = ['@/lib/qr/render-styled', '@/lib/qr/style', '@/lib/qr/render']
const qrImports = specifiers(card).filter((spec) => /(^|\/)qr(\/|$)/.test(spec))
if (!qrImports.includes('@/lib/qr/render-styled')) fail('the card does not draw its code with the repo renderer')
for (const spec of qrImports) {
  if (!PLAIN_RENDERERS.includes(spec)) fail(`the card imports ${spec}: only the plain code renderers may draw a personal link`)
}
const NOT_DRAWING = [/^lib\/(supabase|analytics|attribution|auth)(\/|\.|$)/, /^next\/(headers|server|cache)$/, /^server-only$/]
const fileOf = (path) => [path, `${path}.ts`, `${path}.tsx`, `${path}/index.ts`, `${path}/index.tsx`].find((p) => existsSync(p) && statSync(p).isFile())
const drawing = new Set()
const follow = (path, from) => {
  const file = fileOf(path)
  if (!file) fail(`${from} imports ${path}, which this probe could not find`)
  if (drawing.has(file)) return
  drawing.add(file)
  const text = readFileSync(file, 'utf8')
  if (/fq_ref/.test(text)) fail(`${file} draws the code on the link card and names the member referral cookie`)
  // A type-only import carries no code, so it is not followed.
  for (const spec of specifiers(text.replace(/^\s*import\s+type\b[^\n]*$/gm, ''))) {
    const target = repoPath(file, spec)
    if ([...REWARD_CODE, ...NOT_DRAWING].some((re) => re.test(target ?? spec))) {
      fail(`${file} imports ${spec}: the code on the link card must stay plain drawing code, with no way to count or credit a scan`)
    }
    if (target) follow(target, file)
  }
}
for (const spec of qrImports) follow(spec.slice(2), `${DIR}/sit-next-to-me.tsx`)

console.log('ok')
