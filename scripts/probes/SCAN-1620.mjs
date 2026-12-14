// SCAN-1620: search titles, headings and snippets the 2026-12-14 sitemap crawl flagged. /spaces/<slug>/spotlight carried
// the Space profile's exact title when the Space names no town (jack-up-the-vibe); the Hearts on Fire Spotlight had no
// h1; theme pages ended the tagline with a full stop before " · Frequency"; the four practice pillar pages had 30-41
// character descriptions.
import { readFileSync } from 'node:fs'
const fail = (m) => { console.error('SCAN-1620: ' + m); process.exit(1) }
if (!readFileSync('app/spaces/[slug]/spotlight/page.tsx', 'utf8').includes('title: `${name} · Spotlight`')) fail('a Space Spotlight still shares its title with the Space profile')
if (!/function withNameHeading[\s\S]*<h1 style=/.test(readFileSync('components/spotlight/hearts-on-fire-kit-layouts.tsx', 'utf8'))) fail('the Hearts on Fire Spotlight has no h1')
if (!readFileSync('app/(marketing)/themes/[theme]/page.tsx', 'utf8').includes("entry.tagline.replace(/[.!]\\s*$/, '')")) fail('a theme page title keeps the tagline full stop')
if (!/own\?\.trim\(\) \? `\$\{own\.trim\(\)\} \$\{general\}`/.test(readFileSync('app/discover/practices/pillar/[slug]/page.tsx', 'utf8'))) fail('a practice pillar page still has a one-line description')
console.log('ok')
