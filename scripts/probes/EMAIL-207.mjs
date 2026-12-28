// EMAIL-207: the old Space Email page shows no old screen. The page and the body it drew only show the plan lock;
// every other visit opens the Email app, whose writer, review, undo, test send, look, presets (?to=), Moments,
// Audiences, Results and Settings stand in for the old screens. The rows that pinned the old page read here.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = (m) => {
  console.error(`EMAIL-207: ${m}`)
  process.exit(1)
}
const PAGE = 'app/(main)/spaces/[slug]/settings/email/page.tsx'
const page = read(PAGE)
if (!page.includes("redirect(appAddressForOldEmail(slug, 'email', sp ?? {}))")) fail('the old page does not open the app')
if (/from '@\/components\/spaces\/email\/(email-home|emails-list|email-results|email-audiences|email-settings|email-moments|recent-sends|analytics-panel|suppression-list)'/.test(page)) fail('the old page still draws an old screen')
const body = read('app/(main)/spaces/[slug]/settings/email/email-body.tsx')
if (!body.includes('<FeatureLockedNotice') || !body.includes("redirect(emailTabHref(slug, 'home'))")) fail('the old body is not the lock alone')
if (/from '@\/components\/spaces\/email\/(writer-switch|campaign-list|outcomes-panel|analytics-panel|recent-sends|suppression-list)'/.test(body)) fail('the old body still draws an old panel')

// The app's stand-ins.
const editor = read('components/frequency/email/editor.tsx')
if (!editor.includes('Review and send') || !editor.includes('Send me a test')) fail('the app writer lost Review and send or the test send')
if (!read('components/frequency/email/send-queue.tsx').includes('UNDO_SECONDS')) fail('the app send has no undo')
if (!editor.includes("ed.setLook('plain')")) fail('the app writer has no Plain or Theme look')
if (!read('lib/spaces/email-app-core.ts').includes('if (open.to) return')) fail('the app writer does not take a ?to= preset')
if (!read('app/(main)/spaces/[slug]/email/page.tsx').includes('loadEmailMoments(')) fail('the app Home has no Moments')
const path = read('app/(main)/spaces/[slug]/email/[...path]/page.tsx')
for (const head of ['results', 'audiences', 'settings', 'sequences']) if (!path.includes(`head === '${head}'`)) fail(`the app has no ${head}`)
if (!/memberSegments/.test(read('lib/spaces/email-audiences.ts'))) fail('the app Audiences lost the member lists')
console.log('EMAIL-207: the old Space Email page opens the Email app; only the plan lock is left')
