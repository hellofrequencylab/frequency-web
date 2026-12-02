// LIVE-2771: every link in a project or Deal is one click away. Owner ask 2026-12-02: "I want all the links in
// projects / deals to be clickable. The aim is to easily be able to pop open their event, website, socials,
// relevant links". Fails on the tree before: the drawer showed notes as plain text and saved links only as
// form rows. Runs the real extractor on a real Deal's card notes and checks the drawer draws the row.
import { existsSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const drawer = read('app/(main)/spaces/[slug]/settings/calendar/plan-drawer.tsx')
if (!/<ProjectLinkChips\b/.test(drawer)) bad.push('the project drawer has no Links row')
const row = read('app/(main)/spaces/[slug]/settings/calendar/project-link-chips.tsx')
if (!/target: '_blank', rel: 'noopener noreferrer'/.test(row)) bad.push('web links in the Links row do not open in a new tab')

const src = 'lib/calendar/project-links.ts'
if (!existsSync(src)) bad.push('lib/calendar/project-links.ts is missing')
else {
  const ts = createRequire(pathToFileURL(process.cwd() + '/package.json'))('typescript')
  const js = ts.transpileModule(read(src), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
  const { findProjectLinks } = await import('data:text/javascript,' + encodeURIComponent(js))
  const notes = 'Phone: 440-769-0101\nEmail: info@heartcenterOH.com\nWeb: https://www.heartcenteroh.com\nSocials: instagram.com/heartcenteroh, facebook.com/HeartCenterOH, youtube.com/@pollymanke\nClaim link: https://frequencylocal.com/events/claim/abc'
  const kinds = new Set(findProjectLinks(notes).map((l) => l.kind))
  for (const k of ['phone', 'email', 'website', 'instagram', 'facebook', 'youtube', 'claim']) if (!kinds.has(k)) bad.push(`a ${k} in the notes is not made a link`)
}

if (bad.length) {
  console.error(bad.map((b) => `✗ ${b}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-2771: every project shows a Links row with its website, socials, claim link, email and phone')
