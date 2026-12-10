// LIVE-3393: Meld site headings inherit their section's color, so the app-wide
// `[data-design="frequency"] h2` color never hides them on a dark band.
import { readFileSync } from 'node:fs'
const src = readFileSync('components/sites/meld-public.tsx', 'utf8')
if (!src.includes('[data-house-theme="meld"] :is(h1,h2,h3,h4,h5,h6){color:inherit}')) {
  console.error('LIVE-3393: Meld headings take the app heading color and vanish on dark bands')
  process.exit(1)
}
console.log('LIVE-3393: Meld headings inherit their section color')
