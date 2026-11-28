// Profile banner (owner report 2026-11-28, project thread "Fix profile banner and add default"). The
// member's photo was clipped by the header banner, a member with no banner got a random stock photo,
// and the banner upload was buried in Settings. One probe, one row id per run:
//   LIVE-2561  the photo paints above the cover, a profile with no banner shows the Frequency
//              wordmark, and the owner has a Change banner door on the cover.
// Each check reads the code that decides the consequence (comments stripped).
import { readFileSync } from 'node:fs'

const id = process.argv[2]
const bad = []
const read = (f) => {
  try {
    return readFileSync(f, 'utf8')
  } catch {
    bad.push(`cannot read ${f}`)
    return ''
  }
}
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

if (id === 'LIVE-2561') {
  const css = code(read('app/themes/frequency/members-c.css'))
  const photo = css.match(/\.mc-id-photo\{[^}]*\}/)?.[0] ?? ''
  if (!/position:relative/.test(photo) || !/z-index:\s*[1-9]/.test(photo)) bad.push('.mc-id-photo is not positioned above the cover, so an overlay cover clips the photo')
  if (!/\.mc-cover-brand\{/.test(css) || !/\.mc-cover-mark\{/.test(css)) bad.push('no wordmark default banner styles')
  const body = code(read('components/frequency/members/profile/profile-body.tsx'))
  if (!body.includes('SITE_BRAND')) bad.push('the default banner does not draw the brand wordmark')
  if (!/mc-cover-brand/.test(body)) bad.push('ProfileBody has no default banner when cover.image is null')
  if (!/cover\.editHref/.test(body)) bad.push('the cover has no owner banner door')
  const page = code(read('app/(main)/people/[handle]/page.tsx'))
  if (/fqPlaceholderArt\(/.test(page)) bad.push('the profile still falls back to a stock photo')
  if (!page.includes("'/settings/profile#header-image'")) bad.push('the owner door does not link to the header upload')
  const form = code(read('app/(main)/settings/profile/profile-form.tsx'))
  if (!form.includes('id="header-image"')) bad.push('Settings, profile has no #header-image anchor')
} else {
  bad.push(`unknown row ${id}`)
}

if (bad.length) {
  console.error(`${id}: FAIL\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log(`${id}: ok`)
