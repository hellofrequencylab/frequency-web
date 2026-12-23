// SCAN-1661: a coverless header with the scrim off draws its title and buttons in page text tones,
// not cream on the light placeholder gradient (2026-12-23 visual walk, /channels/movement).
// Run: node scripts/probes/SCAN-1661.mjs
import fs from 'node:fs'

const s = fs.readFileSync('components/templates/page-hero.tsx', 'utf8')
const bad = []
if (!/const inkOnPlaceholder = !background && !coverImage && oStyle === 'none'/.test(s)) bad.push('PageHero does not detect a coverless, scrim-less hero')
if (!/'--color-on-ink': 'var\(--color-text\)'/.test(s)) bad.push('the on-ink tokens are not re-pointed at the page text tone')
if (!/inkOnPlaceholder \? \{ \.\.\.frame\?\.style, \.\.\.PLACEHOLDER_INK \}/.test(s)) bad.push('the section does not apply the re-pointed tokens')
if (bad.length) {
  console.error('SCAN-1661 FAIL\n - ' + bad.join('\n - '))
  process.exit(1)
}
console.log('SCAN-1661 OK: coverless headers read in page text tones')
