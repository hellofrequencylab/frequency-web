// SCAN-1617: an empty Space profile stays out of the sitemap and says noindex. The 2026-12-14 crawl found ten
// Space roots in the sitemap whose page was only the shared chrome (41-57 words: coastal-hub, encinitas-nexus,
// awesome-possum, a crypto notes Space...). One pure rule (lib/seo/thin-space.ts) feeds both the sitemap and
// the profile metadata, so the two cannot disagree.
import { readFileSync, existsSync } from 'node:fs'
const fail = (m) => { console.error('SCAN-1617: ' + m); process.exit(1) }
if (!existsSync('lib/seo/thin-space.ts')) fail('no thin-space rule')
const rule = readFileSync('lib/seo/thin-space.ts', 'utf8')
if (!/export function isThinSpace/.test(rule)) fail('isThinSpace is not exported')
const discovery = readFileSync('lib/spaces/discovery.ts', 'utf8')
if (!/thin: isThinSpace\(/.test(discovery)) fail('the networked Space reader does not judge thinness')
const sitemap = readFileSync('app/sitemap.ts', 'utf8')
if (!/spaces\.filter\(\(s\) => !s\.thin\)/.test(sitemap)) fail('the sitemap still lists empty Space profiles')
const meta = readFileSync('lib/spaces/profile-metadata.ts', 'utf8')
if (!/await profileIsThin\(space\.slug\)/.test(meta)) fail('an empty Space profile does not say noindex')
console.log('ok')
