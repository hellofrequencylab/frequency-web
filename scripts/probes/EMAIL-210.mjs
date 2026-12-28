// EMAIL-210: every people door opens only the Email app. Message Member (platform and Space), Say hi and the Space
// roster's Email selected start a draft aimed at exactly those people in the app's writer; admin Marketing's New
// email and drafts open the app. No old composer is mounted behind any of them; when the app is not open to the
// viewer, a short note says where email is written.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = (m) => {
  console.error(`EMAIL-210: ${m}`)
  process.exit(1)
}
const OLD = /MemberComposer|SpaceMemberComposer|MarketingComposePopup|SpaceEmailComposePopup|EmailEditorPane/
const files = {
  'components/people/member-viewer/crm-member-detail.tsx': ['startMemberEmailInApp(profileId)', 'startSpaceMemberEmailInApp(slug, address)'],
  'components/people/member-viewer/welcome-glow.tsx': ['markWelcomedAction(profileId)'],
  'modules/crm/components/space-contacts-list.tsx': ['startSpacePickedEmailInApp(slug, chosen.map((c) => c.id))'],
  'components/admin/crm/marketing-workspace.tsx': ['if (emailAppSlug) return router.push(emailWriteHref(emailAppSlug))', 'if (emailAppSlug) return router.push(emailWriteHref(emailAppSlug, { edit: id }))'],
}
for (const [f, needs] of Object.entries(files)) {
  const src = read(f).replace(/^\s*(\/\/|\*|\/\*).*$/gm, '')
  if (OLD.test(src)) fail(`${f} still mounts an old composer`)
  for (const n of needs) if (!src.includes(n)) fail(`${f} lost its app door: ${n}`)
}
const act = read('modules/crm/components/space-member-composer-actions.ts')
const picked = act.slice(act.indexOf('export async function startSpacePickedEmailInApp('))
if (!picked.includes('requireSpaceEditorBySlug(slug)') || !picked.includes('{ contacts: ids }') || !picked.includes('if (app.locked) return ok({ href: null, locked: true })')) fail('Email selected is not a gated, picked-people draft in the app')
const page = read('app/(main)/admin/crm/marketing/page.tsx')
if (!page.includes('emailWriteHref(appSlug, { edit: open })') || !page.includes('emailAppSlug={appSlug}')) fail('admin Marketing does not open the app')
if (!read('lib/spaces/platform-email-actions.ts').includes('`profile:${profileId}`')) fail('Message Member is not a one-member Frequency email')
console.log('EMAIL-210: every people door opens only the Email app')
