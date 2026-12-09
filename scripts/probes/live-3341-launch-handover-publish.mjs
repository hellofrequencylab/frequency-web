// LIVE-3341: a member who finished Launch Your Business (Save) landed on /launch's "What do you want to build today?"
// hub, which offered the same builders again and buried "Pick up where I left off" under six cards, so the Space they
// had just built was never made unless they found it. /launch must send a handed-over draft with no Space yet straight
// to the Spotlight step's Publish. Fails while that redirect or its rule is missing.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const page = read('app/(main)/launch/page.tsx')
const rule = read('lib/launch/resume.ts')
if (!/export function handedOverDraft\(/.test(rule)) bad.push('lib/launch/resume.ts has no handedOverDraft rule')
if (!/phase === 'launch' && !!l\.resume\.draft && !l\.spaceId/.test(rule)) bad.push('handedOverDraft no longer reads a handed-over draft with no Space')
if (!/if \(handedOverDraft\(launch\)\) redirect\(inFlowHref\(launchStepHref\('spotlight'\)\)\)/.test(page)) bad.push('/launch does not send a handed-over draft to the Spotlight step')
const at = page.indexOf('handedOverDraft(launch)')
const hub = page.indexOf('<BuildHub built={[]} />')
if (at < 0 || hub < 0 || at > hub) bad.push('the redirect must run before the pick-one hub renders')

if (bad.length) {
  console.error('LIVE-3341 FAIL:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3341 ok: a finished Launch Your Business draft lands on Publish, not the pick-one hub')
