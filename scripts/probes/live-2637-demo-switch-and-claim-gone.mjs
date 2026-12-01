// LIVE-2637 (owner, 2026-12-01): demo content is removed from Frequency. This row is the member half:
// the account menu's Demo content switch and the demo Circle claim card are gone, and nothing renders them.
import { existsSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

for (const p of ['components/layout/demo-toggle.tsx', 'components/circles/claim-circle.tsx', 'app/(main)/circles/[slug]/claim-actions.ts']) {
  assert(!existsSync(p), `${p} is still in the tree`)
}
const tools = readFileSync('components/frequency/members/shell/account-tools.tsx', 'utf8')
assert.doesNotMatch(tools, /DemoToggle|demoHidden/, 'the account menu still carries the Demo content switch')
assert.doesNotMatch(readFileSync('app/(main)/layout.tsx', 'utf8'), /demoHidden|viewerHidesDemo/, 'the shell still reads the demo cookie for the menu')
assert.doesNotMatch(readFileSync('app/(main)/circles/[slug]/(circle)/layout.tsx', 'utf8'), /ClaimCircle|DemoClaimCard/, 'a Circle page still offers the demo claim')
console.log('The Demo content switch and the demo Circle claim are gone.')
