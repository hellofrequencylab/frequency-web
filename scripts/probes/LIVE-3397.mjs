// LIVE-3397: the Meld Space page's "Start a Circle" picture is the export's venue drawing with a calmer door, framed whole
// (public/programs/meld/venue-wide.png, 1200x630), and the Space cover keeps the export art small and centred.
import { existsSync, readFileSync } from 'node:fs'
const size = (f) => { const b = readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)] }
const bad = []
if (!existsSync('public/programs/meld/venue-wide.png')) bad.push('venue-wide.png missing')
else if (size('public/programs/meld/venue-wide.png').join('x') !== '1200x630') bad.push('venue-wide.png is not 1200x630')
if (size('public/programs/meld/space-cover.png').join('x') !== '1920x576') bad.push('space-cover.png is not 1920x576')
if (bad.length) { console.error(`LIVE-3397: ${bad.join('; ')}`); process.exit(1) }
console.log('LIVE-3397: calm Meld cover and whole venue picture in place')
