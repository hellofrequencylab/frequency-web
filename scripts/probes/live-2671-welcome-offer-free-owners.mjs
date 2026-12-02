// LIVE-2671: the February welcome offer is only for an owner who still has a free Space. An owner who already
// subscribed is never pushed to /offer and never sees a 10% countdown on what they bought.
import { readFileSync } from 'node:fs'

const src = readFileSync('lib/offers/operator-offer-server.ts', 'utf8')
const bad = []
const due = src.match(/async function offerIsDue\(profileId: string\): Promise<boolean> \{([\s\S]*?)\n\}/)?.[1] ?? ''
if (!/if \(!\(await ownsFreeSpace\(profileId\)\)\) return false/.test(due)) bad.push('offerIsDue never checks that the owner still has a free Space, so a paying owner is pushed to the offer')
if (!/offer\.status === 'live'\) return \(await ownsFreeSpace\(profileId\)\)/.test(src)) bad.push('a running welcome clock keeps counting down for an owner who already paid')
if (bad.length) {
  console.error('LIVE-2671: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-2671: the welcome offer and its countdown are for owners with a free Space only')
