import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const shell = readFileSync('components/sites/editor/shell.tsx', 'utf8')
assert.ok(shell.includes('review?.context === reviewContext'), 'A layout review must belong to the current page and draft')
assert.ok(shell.includes('setLayoutProposal({ context: reviewContext, slug, menu'), 'A reply keeps the original request context')
assert.ok(shell.includes('if (shotPreparing) return'), 'Wait for the selected image before sending')
assert.ok(shell.includes('if (selection !== shotSelection.current) return'), 'Late images must be discarded')
assert.ok(shell.includes('latest.current !== draft'), 'Applying must recheck the latest draft')
console.log('LIVE-4558 passed. Draft identity and screenshot selection guard the proposal.')
