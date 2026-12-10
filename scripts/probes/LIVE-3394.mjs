// LIVE-3394: the Meld site keeps the export's Home gallery and Find "Where we meet" sections (no sample people or days).
import { readFileSync } from 'node:fs'
const src = readFileSync('components/sites/meld-pages.ts', 'utf8')
const bad = []
if (!src.includes('Real rooms, real work.') || !src.includes('Coworking time')) bad.push('Home gallery missing')
if (!src.includes('data-role=\\"locations\\"') || !src.includes('Circles can meet in homes')) bad.push('Find "Where we meet" missing')
if (/Rosa|Thursday/.test(src)) bad.push('sample host or weekday published')
if (bad.length) { console.error(`LIVE-3394: ${bad.join('; ')}`); process.exit(1) }
console.log('LIVE-3394: Home gallery and Where we meet are on the Meld site')
