// LIVE-3566 (owner 2026-12-11: "The page How To Start a Circle has ZERO CTAs to start a circle ... make sure
// they can actually start a circle"). The guide sends readers into the real Circle builder from the hero, the
// steps, the "We hand you the rails" beat, the Where to start section and the close, through /join with
// next=/circles/new (a new visitor signs up and lands in the builder; a member is sent straight there). The
// generator renders the hero's and the close's second button, and the old Quest link (a Zaps feature anchor,
// not a host path) points at the Starter Circles instead.
import { readFileSync } from 'node:fs'
const code = (f) => readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, '')
const bad = []
const spec = code('lib/page-editor/templates/how-to-start-a-circle.ts')
const gen = code('lib/page-editor/templates/article.ts')
if (!spec.includes("const START_CIRCLE_HREF = '/join?next=/circles/new'")) bad.push('no door into /circles/new')
if (!/heroCtaLabel: 'Start a Circle',\s*heroCtaHref: START_CIRCLE_HREF/.test(spec)) bad.push('the hero does not lead with Start a Circle')
if (!/ctaLabel: 'Start a Circle',\s*ctaHref: START_CIRCLE_HREF,\s*secondaryLabel: 'Join Crew'/.test(spec)) bad.push('the close does not lead with Start a Circle')
const buttons = (spec.match(/label: 'Start a Circle', href: START_CIRCLE_HREF/g) || []).length
if (buttons < 2) bad.push(`only ${buttons} in-section Start a Circle buttons (steps and Where to start need one each)`)
if (!/ctaLabel: 'Start a Circle',\s*ctaHref: START_CIRCLE_HREF,\s*\},/.test(spec)) bad.push('the We hand you the rails beat has no Start a Circle button')
if (/QUEST_HREF/.test(spec)) bad.push('the host-path link still points at the Quest feature anchor')
if (!spec.includes("STARTERS_HREF = '/join?next=/circles/templates'")) bad.push('no link to the Starter Circles')
if ((gen.match(/ctaSecondaryLabel: spec\.heroSecondaryLabel \?\? ''/g) || []).length !== 2) bad.push('the generator drops the hero second button in a layout')
if ((gen.match(/ctaSecondaryLabel: spec\.close\.secondaryLabel \?\? ''/g) || []).length !== 2) bad.push('the generator drops the close second button in a layout')
if (!code('components/frequency/site/pages/join/frequency-join.tsx').includes('`/sign-in?next=${encodeURIComponent(destinationUrl)}`')) bad.push('the sign-up card Log in link drops next, so a returning member loses the builder')
if (!/imageUrl: row\.image_url == null \? null : ownOriginPath\(String\(row\.image_url\)\)/.test(code('lib/circles/templates-data.ts'))) bad.push('a Starter photo stored as an absolute own-site URL still breaks in the builder')
if (bad.length) { console.error('LIVE-3566: ' + bad.join('; ')); process.exit(1) }
console.log('LIVE-3566: the Start a Circle guide sends readers into the Circle builder from the hero, the steps, the beat, Where to start and the close')
