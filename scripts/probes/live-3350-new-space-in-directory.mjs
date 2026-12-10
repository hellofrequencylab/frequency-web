// LIVE-3350: a networked Space launched at 9:00 was missing from /discover/spaces until about 10:00, because the
// directory is cached for an hour and nothing dropped that cache when a Space was born. Fails while createSpace does not
// revalidate the directory.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const provision = read('lib/spaces/provision.ts')
const birth = provision.slice(provision.indexOf('await ensureSpacePageBlocks(spaceId)'))
if (!/revalidatePath\('\/discover\/spaces', 'layout'\)/.test(birth.slice(0, 1200))) {
  console.error('LIVE-3350 FAIL: createSpace does not refresh /discover/spaces, so a new Space waits up to an hour to be listed')
  process.exit(1)
}
console.log('LIVE-3350 ok: a new networked Space is listed in the directory right away')
