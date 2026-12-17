// LIVE-4363: Own This Theme! never showed in the website editor. The editor runs on the Space's own site host and signs
// people in with the site-admin pass; the offer and checkout actions read only the Frequency session, so every check
// there said "no". The actions now also accept the site-admin pass on the request's own host (never a client-supplied host).
import { readFileSync } from 'node:fs'

const read = (f) => readFileSync(f, 'utf8')
const actions = read('lib/theme/exclusive-sale-actions.ts')
const fails = []
if (!/import \{ authorizeWebsiteEditor \} from '@\/lib\/sites\/editor\/authorization'/.test(actions)) fails.push('the actions do not know the site-admin pass')
if (!/async function authorizeBuyer\(spaceId: string\)[\s\S]*?getCallerProfile\(\)[\s\S]*?authorizeWebsiteEditor\(requestHost\)[\s\S]*?editor\?\.space\.id === spaceId/.test(actions)) fails.push('authorizeBuyer does not fall back to the editor pass on the request host')
if (/host\?: string/.test(actions)) fails.push('a client-supplied host must never pick the gate')
if (fails.length) {
  console.error('LIVE-4363 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4363: Own This Theme! is offered inside the website editor')
