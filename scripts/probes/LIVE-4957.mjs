// LIVE-4957: the Spaces chapter photos drift with the scroll like Spaces.html's chapters. Fails while the ShowChapter
// photo has no data-px (SiteFx parallax hook) or the frame does not overscan and clip it (a drifting photo would show an edge).
import { readFileSync } from 'node:fs'
const tsx = readFileSync('components/frequency/site/pages/spaces/frequency-spaces.tsx', 'utf8')
const css = readFileSync('app/themes/frequency/site-pages-showcase.css', 'utf8')
const bad = []
if (!/<img[^>]*data-px="\.\d+"/s.test(tsx)) bad.push('chapter photo has no data-px')
if (!/\.pa-show \.show-ph\s*\{[^}]*overflow:\s*hidden/.test(css)) bad.push('chapter frame does not clip')
if (!/\.pa-show \.show-ph img\s*\{[^}]*scale:\s*1\.\d+/.test(css)) bad.push('chapter photo is not overscanned')
if (bad.length) {
  console.error('LIVE-4957: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4957: Spaces chapter photos drift with the scroll inside an overscanned frame')
