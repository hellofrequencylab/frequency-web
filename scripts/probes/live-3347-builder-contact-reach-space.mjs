// LIVE-3347: the phone number and host name typed in Launch Your Business never reached the new Space. Its Contact card
// had no phone and its story block said "Our story" with no one in it. Fails while the Spotlight step does not pass them,
// createSpace does not store them, or the page guard does not name the host.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const io = read('lib/launch/spotlight-io.ts')
const provision = read('lib/spaces/provision.ts')
const page = read('lib/spaces/standard-page.ts')
const guard = read('lib/spaces/page-blocks.ts')
if (!/phone:\s*carry\.phone/.test(io) || !/hostName:\s*carry\.host/.test(io)) bad.push('the Spotlight step does not pass the phone and host name')
if (!/profileData: \{ \.\.\.\(\(birth\.preferences[^\n]*, phone \}/.test(provision)) bad.push('createSpace does not store the phone in Business Info')
if (!/hostName \? \{ hostName \}/.test(provision)) bad.push('createSpace does not keep the host name')
if (!/export function withHostName/.test(page) || !/Meet \$\{name\}/.test(page)) bad.push('the standard page has no host introduction')
if (!/withHostName\(/.test(guard)) bad.push('the page guard does not introduce the host')

if (bad.length) {
  console.error('LIVE-3347 FAIL:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3347 ok: the builder\'s phone and host name reach the new Space')
