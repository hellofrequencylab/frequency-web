// EMAIL-232: on Frequency's own Space the writer's To chip names the platform list and its reach (what Review shows
// and what the send uses, EMAIL-200), never the root Space's own contacts ("Subscribed members, 5 people" while
// Review said "All members (not unsubscribed), 104"). Fails when the writer reads the Space audience for the root.
import { readFileSync } from 'node:fs'
const src = readFileSync('app/(main)/spaces/[slug]/email/_routes/write.tsx', 'utf8')
const bad = []
if (!src.includes("import { isPlatformSpace, loadPlatformReview } from '@/lib/spaces/platform-email'")) bad.push('the writer does not know the platform Space')
if (!/const root = platform && !readOnly \? await loadPlatformReview\(space\.id, email\.id\)/.test(src)) bad.push('the writer does not read the platform list')
if (!/root \? root\.summary\.eligible : await countSpaceAudience/.test(src)) bad.push('To counts the root Space contacts')
if (!/audience=\{\{ label: toLabel, count/.test(src)) bad.push('To names the Space list on the root')
if (bad.length) {
  console.error('EMAIL-232: ' + bad.join(' | '))
  process.exit(1)
}
console.log("EMAIL-232: the writer's To on Frequency's own Space matches Review")
