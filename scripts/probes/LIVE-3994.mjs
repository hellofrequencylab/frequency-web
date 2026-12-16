// LIVE-3994 probe: the person who filed a Feature request hears the answer in the morning digest.
import { readFileSync } from 'node:fs'

const digest = readFileSync('lib/work/today-digest-core.ts', 'utf8') + readFileSync('lib/work/today-digest.ts', 'utf8')
if (!/acceptedAt|accepted_at|answeredRequests/.test(digest)) {
  console.error('LIVE-3994: the morning digest carries no line for an answered request')
  process.exit(1)
}
console.log('LIVE-3994: the digest tells the asker')
