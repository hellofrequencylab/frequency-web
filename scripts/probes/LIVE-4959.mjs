// LIVE-4959: with the Email app on, the CRM's personal welcome ("Say hi") opens the app's writer, and a one-member
// email sent from the app (either audience spelling) clears the welcome glow.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const act = read('lib/spaces/platform-email-actions.ts')
if (!/export async function startWelcomeInApp\(/.test(act)) bad.push('no welcome door into the app')
else {
  const body = act.slice(act.indexOf('export async function startWelcomeInApp('))
  if (!body.includes('writerGate()')) bad.push('the welcome door is not writer-gated')
  if (!body.includes('startWelcomeDraftAction(profileId)')) bad.push('the app welcome is not the same pre-filled draft')
  if (!body.includes('emailWriteHref(slug, { edit: draft.data.id })')) bad.push('the welcome does not open the writer')
}
const viewer = read('components/people/member-viewer/member-viewer.tsx')
if (!viewer.includes('startWelcomeInApp(m.id)')) bad.push('the roster still opens the old welcome pop-up')
if (/onOpen=\{setWelcomeFor\}|onWelcome=\{glows\(m\) \? setWelcomeFor/.test(viewer)) bad.push('a Say hi door skips the app')
if (!read('lib/crm/welcome-io.ts').includes('ids.map(appSegment)')) bad.push('a Message Member sent from the app does not clear the glow')
if (bad.length) {
  console.error(`LIVE-4959: ${bad.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-4959 ok')
