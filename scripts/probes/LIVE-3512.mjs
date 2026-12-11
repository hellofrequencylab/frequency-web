// LIVE-3512 (owner 2026-12-11: "a frequ.co share link that's generic and looks good", "make sure the share card is
// the best ever"). frequ.co/signup lands on /join, which shared the general Frequency card titled "Get started".
// Fails while /join names the general card, or no page/join card is drawn.
import { readFileSync } from 'node:fs'
const page = readFileSync('app/join/(induction)/page.tsx', 'utf8')
const cards = readFileSync('lib/og/page-cards.ts', 'utf8')
const bad = []
if (/ROOT_OG_IMAGES/.test(page)) bad.push('/join still shares the general card')
if (!page.includes("shareCardImages('page/join'") || !page.includes("twitterCardImages('page/join')")) bad.push('/join does not name its own card')
if (!/\n  join: \{[\s\S]*?title: '[^']+'[\s\S]*?photo: `[^`]+`/.test(cards)) bad.push('no card drawn for page/join')
if (bad.length) { console.error('LIVE-3512: ' + bad.join('; ')); process.exit(1) }
console.log('LIVE-3512: /join (frequ.co/signup) shares its own invite card')
