#!/usr/bin/env node
// SEC-079: an event claim lands only while the link's token is still the event's token. Aikido retest
// 2026-12-28 after SEC-067: claimEvent's compare-and-set did not re-check claim_token, so a tap on a link
// revoked by regeneration could still win. Consequence measured by the race test.
import { execFileSync } from 'node:child_process'
try { execFileSync('pnpm', ['exec', 'vitest', 'run', 'lib/events/claim-event-race.test.ts', '-t', 'SEC-079'], { stdio: 'inherit' }) } catch { console.error('SEC-079: a revoked claim link can still claim the event'); process.exit(1) }
console.log('SEC-079 ok')
