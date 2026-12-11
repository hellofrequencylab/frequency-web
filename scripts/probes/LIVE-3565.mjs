// LIVE-3565 (owner 2026-12-11): /how-to-start-a-circle opens on a real photo of people sitting in a circle,
// described in alt text, and its copy grows in three directions (why circles matter, search answers with
// FAQPage schema, quotable definitions with North County named once) while every search safeguard holds:
// same URL, canonical, title and H1, and every question, step and FAQ answer that was already ranking.
import { readFileSync } from 'node:fs'
const rd = (f) => readFileSync(f, 'utf8')
const code = (f) => rd(f).replace(/^\s*\/\/.*$/gm, '')
const bad = []
const spec = code('lib/page-editor/templates/how-to-start-a-circle.ts')
const route = code('app/(marketing)/how-to-start-a-circle/page.tsx')
const hero = code('components/page-editor/blocks/sections.tsx')
const gen = code('lib/page-editor/templates/article.ts')

if (!/const HERO_IMAGE = '\/images\/site\/meditation-circle-outdoor\.jpg'/.test(spec)) bad.push('the hero is not the circle photo')
if (!/alt: 'A large circle of people sitting/.test(spec)) bad.push('the hero photo has no alt describing the circle')
if (!/\.\.\.\(spec\.image && spec\.alt \? \{ alt: spec\.alt \} : \{\}\)/.test(gen)) bad.push('the article generator drops the hero alt')
if (!/alt=\{image \? alt \?\? '' : ''\}/.test(hero) || !/alt: \{ type: 'text', label: 'Alt text \(image variant/.test(hero)) bad.push('the Hero block does not render or edit alt text')
if (!route.includes("'/images/site/meditation-circle-outdoor.jpg'")) bad.push('the Article node does not carry the hero photo')

// The safeguards: URL, canonical, title and H1 keep their words.
if (!route.includes("const PATH = '/how-to-start-a-circle'") || !route.includes('alternates: { canonical: PATH }')) bad.push('URL or canonical moved')
if (!route.includes('const TITLE = "How to start a Circle with people near you"')) bad.push('the title changed')
if (!/title: 'How to start a Circle',/.test(spec)) bad.push('the H1 changed')
for (const q of ['How many people do I need to start a group?', 'What are the steps to start a Circle?', 'Why do most community groups fizzle out?', 'What does it cost to start a Circle?', 'Where to start']) {
  if (!spec.includes(`question: '${q}'`)) bad.push(`a ranking section is gone: ${q}`)
}
for (const q of ['How do I start a Circle?', 'How often should a Circle meet?', 'What do you actually do at a Circle meeting?', 'Do I have to be an extrovert to host a Circle?']) {
  if (!spec.includes(`q: '${q}'`)) bad.push(`an FAQ answer is gone: ${q}`)
}
// The additions.
for (const q of ['What is a Circle?', 'Why do circles matter?', 'What happens at a first Circle gathering?', 'Where should a Circle meet?']) {
  if (!spec.includes(`question: '${q}'`)) bad.push(`missing section: ${q}`)
}
if ((spec.match(/\bq: '/g) || []).length < 12) bad.push('the FAQ (FAQPage schema) has fewer than 12 answers')
if (!/North County San Diego/.test(spec) || !spec.includes('(/north-county-san-diego)')) bad.push('no local North County line and link')
if (!/howToAfter: 4/.test(spec)) bad.push('the five steps no longer follow the steps question')
if (/—/.test(spec)) bad.push('an em dash in the copy')
if (!/'how-to-start-a-circle': \{ published: '2026-06-24', updated: '2026-12-11' \}/.test(rd('lib/seo/guide-dates.ts')) || !route.includes("const UPDATED = '2026-12-11'")) bad.push('the updated date did not move with the copy')

if (bad.length) { console.error('LIVE-3565: ' + bad.join('; ')); process.exit(1) }
console.log('LIVE-3565: the Start a Circle guide opens on a described circle photo and adds four answers and five FAQs, URL, title, H1 and every ranking answer intact')
