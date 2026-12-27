// LIVE-4871: photos picked straight from the device open in the one image editor before they upload.
// Fails when the edit-before-upload step is gone or a member photo picker skips it.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const hook = read('components/image-edit/use-edit-before-upload.tsx')
if (!/export function useEditBeforeUpload/.test(hook) || !/import\('\.\/image-editor'\)/.test(hook)) bad.push('no edit-before-upload step on the shared editor')
if (!/onSkip=/.test(hook) || !/onLoadError=/.test(hook)) bad.push('the step can block an upload (no Use as is, or no pass-through when the photo cannot open)')
for (const f of [
  'components/feed/composer.tsx',
  'components/feed/capture-box.tsx',
  'components/events/event-activity.tsx',
  'components/events/recap-album.tsx',
  'app/onboarding/form.tsx',
  'app/join/(induction)/induction.tsx',
  'app/join/(induction)/feature-funnel.tsx',
  'components/frequency/site/pages/join/frequency-join.tsx',
  'components/admin/modules/personal-appearance-module.tsx',
  'components/frequency/site/pages/create-space/create-space-photos.tsx',
]) {
  const s = read(f)
  if (!/useEditBeforeUpload\(/.test(s) || !/photoEdit\.open\(/.test(s) || !/\{photoEdit\.dialog\}/.test(s)) bad.push(`${f} uploads without the edit step`)
}
if (bad.length) {
  console.error('LIVE-4871: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4871: post, profile, join, event and recap photos open in the shared editor before they upload')
