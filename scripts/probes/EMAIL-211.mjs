// EMAIL-211: the old Space Marketing page (the designer) and the Marketing tab's old dashboard are gone. The page
// opens the Email app (keeping ?open=<draft>) and shows only the plan lock; the tab opens the app or reads the
// Email lock beside the other marketing tools. The app's writer stands in for the designer: blocks, Vera, a draft
// opened by id, the Space's own look.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = (m) => {
  console.error(`EMAIL-211: ${m}`)
  process.exit(1)
}
const page = read('app/(main)/spaces/[slug]/marketing/page.tsx')
if (!page.includes("redirect(appAddressForOldEmail(slug, 'marketing', { open: (await searchParams)?.open }))")) fail('the old Marketing page does not open the app')
if (!page.includes('<FeatureLockedNotice') || /SpaceEmailWorkspace|SpaceEmailTabs/.test(page)) fail('the old Marketing page still draws the designer')
const tab = read('components/spaces/marketing/space-marketing.tsx')
if (!tab.includes('redirect(`/spaces/${slug}/email`)') || !tab.includes('<EmailBody slug={slug} />')) fail('the Marketing tab does not open the app or the lock')
if (/SpaceMarketingDashboard|MarketingQuickStats/.test(tab)) fail('the Marketing tab still draws the old dashboard')
if (!read('lib/spaces/email-app-core.ts').includes("'marketing'")) fail('old ?open= links do not reach the app')
const editor = read('components/frequency/email/editor.tsx')
if (!editor.includes("ed.setLook('plain')") || !editor.includes('Review and send')) fail('the app writer lost its look or review')
if (!read('components/frequency/email/vera-ask.tsx')) fail('the app has no Vera')
console.log('EMAIL-211: the old Marketing page and tab open the Email app; only the plan lock is left')
