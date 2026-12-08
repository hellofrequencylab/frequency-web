// LIVE-3175: the blank platform root Space (/spaces/frequency) had a public, indexable profile with an event list.
// Its public profile routes now land on Frequency's own Space, /spaces/hq.
import { readFileSync } from 'node:fs'

const layout = readFileSync('app/(main)/spaces/[slug]/(profile)/layout.tsx', 'utf8')
if (!/if \(space\.type === 'root'\) permanentRedirect\('\/spaces\/hq'\)/.test(layout)) {
  console.error('LIVE-3175: the root Space public profile does not redirect to /spaces/hq')
  process.exit(1)
}
console.log('LIVE-3175: the root Space has no public profile; it lands on /spaces/hq')
