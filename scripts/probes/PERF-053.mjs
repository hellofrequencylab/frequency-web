// PERF-053: a tap on a card or tag is a redirect, so nothing the phone does not need waits in front of it.
// Owner report 2026-12-18: an NFC tag on his card (/q/<slug> -> /c/<token> -> his Spotlight) sat on a slow
// frequencylocal.com before the Spotlight, which itself loaded fast. Fails while a /q code that points at a
// member card sends the phone a second hop to /c, or while either door writes its counts before the redirect.
import { readFileSync } from 'node:fs'
const bad = []
const q = readFileSync('app/q/[slug]/route.ts', 'utf8')
const c = readFileSync('app/c/[token]/route.ts', 'utf8')
if (!/import \{ GET as openMemberCard \} from '@\/app\/c\/\[token\]\/route'/.test(q) || !/memberCardPath\(/.test(q)) bad.push('/q still sends a card tag through a second hop to /c')
if (!/after\(async \(\) => \{\s*await admin\s*\.rpc\('record_qr_scan'/.test(q)) bad.push('/q writes the scan before it redirects')
if (/const profileId = await getMyProfileId\(\)/.test(q)) bad.push('/q reads the scanner after the code row instead of with it')
if (/await Promise\.allSettled\(sideEffects\)/.test(c) || !/after\(\(\) =>\s*Promise\.allSettled\(/.test(c)) bad.push('/c writes the tap, contact and Zaps before it redirects')
if (!/Promise\.all\(\[getMyProfileId\(\), enabled \? resolveTappedCard\(token\)/.test(c)) bad.push('/c reads the tapper and the card one after the other')
if (bad.length) { console.error('PERF-053:\n- ' + bad.join('\n- ')); process.exit(1) }
console.log('PERF-053 ok: a card tag opens its card in one hop, and both doors count after the redirect')
