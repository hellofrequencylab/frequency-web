// LIVE-4493: every line on Alloy's theme page is true of Alloy: the look controls its manifest supports, the metal (not the fonts)
// on the Space page, one starter kit and the real Space address.
import { readFileSync } from 'node:fs'

const fails = []
const need = (ok, words) => { if (!ok) fails.push(words) }
const read = (f) => readFileSync(f, 'utf8')
const data = read('lib/themes/theme-feature-data.ts')
const alloy = data.slice(data.indexOf("  alloy: {\n"), data.indexOf('    faq: [', data.indexOf("  alloy: {\n")))
const dials = JSON.parse(read('lib/themes/manifests/alloy.manifest.json')).editor.dials
need(/look: \{/.test(alloy), 'Alloy still shows the shared look controls')
need(dials.type === 'fixed' && /\['Fonts', 'Set by the theme/.test(alloy), 'the page offers font sets Alloy does not honour')
need(!/centered|brand color|font sets/.test(alloy), 'the page offers a header, color or font Alloy does not have')
need(/spaceTakes: \{/.test(alloy), 'the page says the Space page wears the fonts')
const page = read('components/frequency/site/pages/themes/frequency-theme-feature.tsx')
need(/oneKit/.test(page), 'a theme with one starter kit still says to switch kits')
for (const f of ['frequency-theme-feature.tsx', 'theme-feature-preview.tsx']) {
  const hosts = [...read(`components/frequency/site/pages/themes/${f}`).matchAll(/([\w.-]+)\/spaces\/yourplace/g)].map((m) => m[1])
  need(hosts.length > 0 && hosts.every((h) => h === 'frequencylocal.com'), `${f} shows an address Frequency does not own`)
}

if (fails.length) {
  console.error('LIVE-4493 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4493: every line on the Alloy theme page is true of Alloy')
