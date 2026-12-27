// LIVE-4873: the practice timer button is sentence case, like every other button (CONTENT-VOICE: sentence
// case for buttons; ADR-2046). Fails while any member-facing file still renders "Start Practice" or
// "Continue Practice".
import { execFileSync } from 'node:child_process'
let hits = ''
try {
  hits = execFileSync('git', ['grep', '-n', '-e', 'Start Practice', '-e', 'Continue Practice', '--', 'app', 'components', 'lib', 'content/help'], { encoding: 'utf8' })
} catch (e) {
  if (e.status !== 1) throw e
}
if (hits.trim()) {
  console.error('LIVE-4873: Title Case timer labels remain:\n' + hits)
  process.exit(1)
}
console.log('LIVE-4873 ok: the timer button reads "Start practice" / "Continue practice"')
