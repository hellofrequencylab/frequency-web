// LIVE-3122 probe: what a person already told us (their Spotlight's name, line and link; their newest Space) fills the
// next builder, signed in (from the profile) and signed out (from the other builders' drafts in this browser), and a
// Space made after a Spotlight carries the Spotlight words.
import fs from 'node:fs'
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '')
const bad = []
const carry = read('lib/feature-builder/carry.ts')
if (!/export function seedFor\(/.test(carry) || !/case 'space':[\s\S]*?tagline: firstLine\(known\.line, 160\)/.test(carry)) bad.push('there is no one map from known facts to each builder (a Spotlight line does not become a Space line)')
if (!read('lib/feature-builder/known-io.ts').includes("from('profiles').select('display_name, handle, bio, website")) bad.push('a member\'s profile Spotlight is not read for the builders')
for (const [route, feature] of [['create-a-space', 'space'], ['free-spotlight', 'spotlight'], ['launch-your-website', 'website'], ['email-marketing', 'email']]) {
  const page = read(`app/(marketing)/${route}/page.tsx`)
  if (!page.includes(`seedFor('${feature}', await loadKnownFacts(profileId))`) || !page.includes('seed={seed}')) bad.push(`/${route} does not start a member with what they already told us`)
}
if (!read('app/(marketing)/launch-your-business/page.tsx').includes('known={known}')) bad.push('/launch-your-business does not start a member with what they already told us')
if (!read('components/frequency/site/pages/feature-builder/feature-studio.tsx').includes('knownFromDrafts((f) => (f === feature ? null : readStored(f)))')) bad.push('a visitor\'s Spotlight draft does not carry into the next builder')
if (!/applySpace[\s\S]*?loadStoredProfile\(profileId\)\)\?\.bio[\s\S]*?patchSpaceWords\(space\.id, \{ about \}\)/.test(read('lib/feature-builder/apply.ts'))) bad.push('a Space made after a Spotlight opens with a blank About')
if (bad.length) { console.error('LIVE-3122:\n  ' + bad.join('\n  ')); process.exit(1) }
console.log('LIVE-3122: every builder starts with what the person already told us')
