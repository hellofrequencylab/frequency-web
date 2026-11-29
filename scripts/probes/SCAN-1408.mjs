#!/usr/bin/env node
// SCAN-1408: one h1 per page on the Space chrome pages and the themed Spotlights (found by the SCAN-1032 public pass).
// Static read, no render (probe CPU ceiling): the render-level proof is components/spotlight/page-title-one-h1.test.tsx.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : null)
const ml = read('components/spotlight/mindless-kit-layouts.tsx')
const nw = read('components/spotlight/new-world-kit-layouts.tsx')
const blocks = read('components/page-editor/blocks/new-world.tsx')
const landing = read('components/spaces/space-landing.tsx')
const css = read('app/themes/frequency/space-page.css')
const test = read('components/spotlight/page-title-one-h1.test.tsx')
if (!ml || !nw || !blocks || !landing || !css) process.exit(79)

const bad = []
if (!/<Logo c=\{c\} width=\{big \? 220 : 180\} title \/>/.test(ml)) bad.push('Mindless Top no longer makes the wordmark the h1, so Stack, Card wall, Calendar first and Shop front have none')
if (!ml.includes('<h1 className="mls-profile-name">')) bad.push('Mindless Profile has no h1')
if ((nw.match(/<Name c=\{c\} size=\{(20|22)\} title \/>/g) ?? []).length < 4) bad.push('a New World Card wall, Calendar first or Shop front head no longer makes the name the h1')
if (!nw.includes('<h1 className="nws-d nws-profile-name">')) bad.push('New World Profile has no h1')
if (/<h1 className="nw-display/.test(blocks)) bad.push('a New World block headline is a bare h1 again, a second h1 under the Space chrome')
if ((blocks.match(/<PageTitle metadata=\{metadata\}/g) ?? []).length < 4) bad.push('fewer than 4 New World headlines go through PageTitle')
if (!/metadata\?\.titleOwned === true \? <h2 data-page-title=""/.test(blocks)) bad.push('PageTitle no longer steps down to h2[data-page-title] when the chrome owns the title')
if (!landing.includes('...(site ? {} : { titleOwned: true })')) bad.push('SpaceLanding does not tell the blocks the chrome owns the title')
if (!/@layer base \{\s*\[data-design="frequency"\] h2\[data-page-title\] \{\s*font-size: var\(--fq-text-h1\)/.test(css)) bad.push('the stepped-down headline lost its h1 size rule')
if (!test || (test.split('expect(').length - 1) < 6) bad.push('the render test components/spotlight/page-title-one-h1.test.tsx is gone or hollow')
if (bad.length) {
  console.error(bad.join('\n'))
  process.exit(1)
}
console.log('SCAN-1408: one h1 on Space chrome pages and the Mindless and New World Spotlights')
