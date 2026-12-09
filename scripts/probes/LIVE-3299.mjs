// LIVE-3299: Jack Up the Vibe's footer fits a phone. Its two footer rows were content-box with the container as max-width, so
// at 390 wide they ran 48px past the screen: the right gutter was lost and the divider line clipped (2026-12-09 theme pass).
import { readFileSync, existsSync } from 'node:fs'

const css = existsSync('components/sites/jack-up-the-vibe-css.ts') ? readFileSync('components/sites/jack-up-the-vibe-css.ts', 'utf8') : ''
const failures = []
for (const sel of ['.hs-footer-top{', '.hs-footer{']) {
  const at = css.indexOf(`.juv-footer-ground ${sel}`)
  const rule = at < 0 ? '' : css.slice(at, css.indexOf('}', at))
  if (!rule) failures.push(`the footer rule ${sel} is missing`)
  else if (/box-sizing:content-box/.test(rule) || !/box-sizing:border-box/.test(rule)) failures.push(`${sel} still adds its gutters on top of the screen width`)
}
if (failures.length) {
  console.error(failures.map((f) => `✗ ${f}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3299: the Jack Up the Vibe footer fits a phone')
