// EMAIL-201: with the Email app on, admin Marketing and the CRM's Message Member open the app, not the old composer.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = (m) => {
  console.error(`EMAIL-201: ${m}`)
  process.exit(1)
}
if (!read('lib/spaces/email-app.ts').includes('return app && !app.locked && !app.readOnly ? root.slug : null')) fail('no read-only-safe root app check')
const page = read('app/(main)/admin/crm/marketing/page.tsx')
if (!page.includes('const appSlug = await rootEmailAppSlug()') || !page.includes('emailWriteHref(appSlug, { edit: open })') || !page.includes('emailAppSlug={appSlug}')) fail('admin Marketing still draws its old screens with the app on')
const ws = read('components/admin/crm/marketing-workspace.tsx')
if (!ws.includes('{!emailAppSlug && <MarketingComposePopup')) fail('the old composer popup still mounts with the app on')
for (const s of ['if (emailAppSlug) return router.push(emailWriteHref(emailAppSlug))', 'if (emailAppSlug) return router.push(emailWriteHref(emailAppSlug, { edit: id }))']) if (!ws.includes(s)) fail(`missing door: ${s}`)
const act = read('lib/spaces/platform-email-actions.ts')
if (!act.includes('writerGate()') || !act.includes('`profile:${profileId}`')) fail('Message Member does not make a gated one-member Frequency email')
if (!read('components/people/member-viewer/crm-member-detail.tsx').includes('startMemberEmailInApp(profileId)')) fail('Message Member still opens the old composer')
console.log('EMAIL-201: admin Marketing and Message Member open the Email app')
