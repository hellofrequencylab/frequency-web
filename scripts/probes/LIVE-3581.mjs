// LIVE-3581: the photo hero's bottom light seam must not match the Frequency kit's
// `section.mk-hero-photo > .z-10` content-column rule (140px + 88px padding), or it grows over the
// hero buttons and eats every tap. The seam carries no z-10 and never takes pointer events.
import { readFileSync } from 'node:fs'

const src = readFileSync('components/marketing/marketing-ui.tsx', 'utf8')
const css = readFileSync('app/themes/frequency/site-blocks.css', 'utf8')
const bad = []
const hero = src.slice(src.indexOf('mk-hero-photo overflow-hidden'), src.indexOf('</section>', src.indexOf('mk-hero-photo overflow-hidden')))
if (!hero) bad.push('PhotoHero not found')
const seams = hero.match(/<div[^>]*className="light-strip[^"]*"[^>]*\/>/g) || []
if (seams.length === 0) bad.push('the photo hero lost its seam')
for (const s of seams) {
  if (/\bz-10\b/.test(s) && /section\.mk-hero-photo > \.z-10/.test(css) && !/\.z-10:not\(\.light-strip\)/.test(css)) {
    bad.push('the photo hero seam carries z-10, so the kit pads it over the hero buttons')
  }
  if (!/pointer-events-none/.test(s)) bad.push('the photo hero seam can take taps')
}
if (bad.length) {
  console.error('LIVE-3581 FAIL:\n  ' + bad.join('\n  '))
  process.exit(1)
}
console.log('LIVE-3581: the photo hero seam stays a 2px line and never covers the hero buttons')
