// LIVE-3346: the cover, logo and host photo a visitor picks in Launch Your Business never reached the Space they launched.
// The hold carried only the choice (a kit slot, or `up` for their own file kept in the browser) and nothing read it: the
// new Space opened on a placeholder cover and no logo. Fails while the kit cover is not passed to createSpace, while
// createSpace does not write it, or while nothing sends their own files once the Space exists.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const io = read('lib/launch/spotlight-io.ts')
const provision = read('lib/spaces/provision.ts')
const pictures = read('lib/launch/carry-pictures.ts')
const saver = read('lib/launch/carried-pictures-io.ts')
const client = read('components/launch/carried-pictures.tsx')
const published = read('app/(main)/launch/step/[step]/published/page.tsx')
const hub = read('app/(main)/launch/page.tsx')
if (!/coverImageUrl:\s*carriedCoverUrl\(carry/.test(io)) bad.push('the Spotlight step does not pass the picked kit cover to createSpace')
if (!/cover_image_url:\s*coverImageUrl/.test(provision)) bad.push('createSpace does not write the picked cover')
if (!/export function carriedCoverUrl/.test(pictures) || !/kitImagery\(/.test(pictures)) bad.push('no kit-slot-to-photo reader')
if (!/brand_logo_url/.test(saver) || !/cover_image_url/.test(saver) || !/uploadProfileImage/.test(saver)) bad.push('their own cover, logo and host photo have no writer')
if (!/getUploads\(\)/.test(client) || !/saveCarriedPictureAction/.test(client) || !/clearUpload\(/.test(client)) bad.push('nothing sends their kept files once the Space exists')
if (!/<CarriedPictures/.test(published) || !/<CarriedPictures/.test(hub)) bad.push('the published pages do not mount the sender')

if (bad.length) {
  console.error('LIVE-3346 FAIL:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3346 ok: the builder\'s cover, logo and host photo reach the new Space')
