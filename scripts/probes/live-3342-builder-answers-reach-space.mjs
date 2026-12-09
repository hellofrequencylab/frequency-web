// LIVE-3342: a Space made from Launch Your Business was born with none of the builder's answers. Its tagline, about and
// city were empty, its page opened with "Say who ... is for ... Edit this block to make it yours" to strangers, its
// handle fell back to the name when the browser hold was gone (another device, a cleared cookie), and the page's closing
// "Book a time" opened a Book page that said "No membership tiers yet". Fails while any of those can come back.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const provision = read('lib/spaces/provision.ts')
const spotlightIo = read('lib/launch/spotlight-io.ts')
const std = read('lib/spaces/standard-page.ts')
const guard = read('lib/spaces/page-blocks.ts')

if (!/\.\.\.\(tagline \? \{ tagline \} : \{\}\)/.test(provision) || !/\.\.\.\(city \? \{ city \} : \{\}\)/.test(provision)) bad.push('createSpace does not write the owner\'s line and town into the new Space')
if (!/tagline: answers\.line \|\| carry\.line, city: carry\.where/.test(spotlightIo)) bad.push('the launch does not pass the Spotlight line and the builder town to createSpace')
if (!/readCarry\(holdFor\(draft\)\.answers\.spotlight\)/.test(spotlightIo) || !/\.\.\.held \}/.test(spotlightIo)) bad.push('the Spotlight and Review publishes do not fall back to the launch\'s saved builder draft for the carry')
if (!/export function withOwnerWords</.test(std) || !/withOwnerWords\(sanitizeNodeLayout\(standardPageDocument\(/.test(guard)) bad.push('the standard page does not open with the owner\'s own line')
if (/buttonUrl: `\/spaces\/\$\{slug\}\/book`/.test(std)) bad.push('the standard page still closes on a Book page a new Space cannot fill')

if (bad.length) {
  console.error('LIVE-3342 FAIL:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3342 ok: the new Space is born with the builder\'s line, town and handle, and its page never opens on instructions')
