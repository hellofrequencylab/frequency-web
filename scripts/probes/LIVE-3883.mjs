// LIVE-3883. Pins the consequence: a Space website's Library block draws the Space's own published writing (the team's
// wall announcements, its Journeys and its Practices), and each piece opens on the site at /journal/<slug>, never on
// Frequency. Facts that make it true: the Library role is live and reads the journal rows, the journal is built from
// the wall as a stranger reads it, the site host and link mapper keep /journal/<slug> on the site, the site's one page
// route draws the reading page, and the sign-in handoff may land back on it.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const role = read('lib/blocks/roles/library.role.json')
const checks = [
  [/"live": true/.test(role), 'the Library role is not live'],
  [/function liveLibrary[\s\S]*readSiteJournalRows/.test(read('components/page-editor/blocks/roles.tsx')), 'the Library block does not read the Space journal'],
  [/post_type === 'announcement'/.test(read('lib/sites/site-journal.ts')), 'the journal is not built from the team announcements'],
  [/createPublicClient\(\)\.rpc\('space_wall_feed'/.test(read('lib/sites/site-journal-load.ts')), 'the journal does not read the wall as a stranger'],
  [/segments\[0\] === SITE_JOURNAL_SEGMENT/.test(read('lib/sites/host.ts')), 'the site host does not serve /journal/<slug>'],
  [read('lib/sites/house-theme.ts').includes('\\/journal\\/([a-z0-9][a-z0-9-]*)'), 'siteLocalHref sends /journal/<slug> off the site'],
  [/journalSlug=\{item\.item\}/.test(read('app/hosted/[host]/[page]/page.tsx')), 'the site page route does not draw a journal piece'],
  [/auth\/site-login\?slug=/.test(read('components/sites/site-journal.tsx')), 'a Journey on the site has no sign-in door'],
  [/\(\?:events\|journal\)/.test(read('lib/sites/site-visitor.ts')), 'the sign-in handoff cannot land back on a journal piece'],
  [/\.hs-journal-door/.test(read('components/sites/shear-css.ts')), 'Shear does not style the journal'],
]
const fails = checks.filter(([ok]) => !ok).map(([, why]) => why)
if (fails.length) {
  console.error(`LIVE-3883 failing: ${fails.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-3883 ok: the Library block draws the Space journal and each piece is read on the website')
