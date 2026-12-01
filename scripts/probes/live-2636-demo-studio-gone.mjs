// LIVE-2636 (owner, 2026-12-01): demo content is removed from Frequency. This row is the operator half:
// the Demo Studio console, its generator and AI palette, the nightly demo-decay cron and the rail's demo
// notice are gone, and nothing in the build, the cron schedule or the admin menu still points at them.
import { existsSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

for (const p of ['app/(main)/admin/demo', 'lib/demo', 'app/api/cron/demo-decay', 'components/sidebar/demo-notice.tsx']) {
  assert(!existsSync(p), `${p} is still in the tree`)
}
assert.doesNotMatch(readFileSync('vercel.json', 'utf8'), /demo-decay/, 'the demo-decay cron is still scheduled')
assert.doesNotMatch(readFileSync('lib/nav/studio.ts', 'utf8'), /href: '\/admin\/demo'/, 'the admin menu still has Demo Studio')
assert.doesNotMatch(readFileSync('lib/observability/slos.ts', 'utf8'), /'demo-decay'/, 'the cron monitor list still names demo-decay')
console.log('Demo Studio, its generator, the decay cron and the demo notice are gone.')
