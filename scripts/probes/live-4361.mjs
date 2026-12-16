// LIVE-4361: Own This Theme! never showed in the website editor. The editor runs on the Space's own site host and signs
// people in with the site-admin pass; the offer and checkout actions read only the Frequency session, so every check
// there said "no". The editor now passes its host and the actions gate on authorizeWebsiteEditor(host).
import { readFileSync } from 'node:fs'

const read = (f) => readFileSync(f, 'utf8')
const actions = read('lib/theme/exclusive-sale-actions.ts')
const button = read('components/themes/own-this-theme-button.tsx')
const shell = read('components/sites/editor/shell.tsx')
const fails = []
if (!/import \{ authorizeWebsiteEditor \} from '@\/lib\/sites\/editor\/authorization'/.test(actions)) fails.push('the actions do not know the site-admin pass')
if (!/async function authorizeBuyer\(spaceId: string, host\?: string \| null\)/.test(actions) || !/editor\.space\.id === spaceId/.test(actions)) fails.push('authorizeBuyer does not gate on the editor pass for a site host')
if (!/ownThisThemeOffer\(spaceId: string, themeId: string, host\?: string \| null\)[\s\S]*?authorizeBuyer\(spaceId, host\)/.test(actions)) fails.push('the offer check ignores the host')
if (!/authorizeBuyer\(spaceId, opts\?\.host\)/.test(actions)) fails.push('the checkout start ignores the host')
if (!/ownThisThemeOffer\(spaceId, themeId, host\)/.test(button) || (button.match(/host \}\)/g) ?? []).length < 2) fails.push('the button does not pass its host')
if (!/<OwnThisThemeButton [^>]*host=\{host\}/.test(shell)) fails.push('the website editor does not give the button its host')
if (fails.length) {
  console.error('LIVE-4361 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4361: Own This Theme! is offered inside the website editor')
