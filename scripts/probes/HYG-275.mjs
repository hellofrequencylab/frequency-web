// HYG-275: CI's Typecheck died at the 8 GiB heap on every run of #6733 (2026-12-25), because a change tsc
// must treat as reaching the whole app rechecks nearly every file and that peaked at 8.6 GB RSS. This
// probe holds the consequence: the full `tsc --noEmit` still runs with no skip, its heap is at least
// 12 GiB, NODE_OPTIONS and the guard read the same number, and the guard refuses a runner without
// 2 GiB of room above that heap.
// Run: node scripts/probes/HYG-275.mjs
import fs from 'node:fs'

const bad = []
const ci = fs.readFileSync('.github/workflows/ci.yml', 'utf8')
const step = ci.split('      - name: Typecheck\n')[1]?.split('\n      - name:')[0] ?? ''
if (!step) bad.push('ci.yml has no Typecheck step')
const heap = Number(step.match(/TYPECHECK_HEAP_MIB: '(\d+)'/)?.[1] ?? 0)
const opts = Number(step.match(/NODE_OPTIONS: --max-old-space-size=(\d+)/)?.[1] ?? 0)
if (heap < 12288) bad.push(`the Typecheck heap is ${heap || opts} MiB, under the 12288 MiB a whole-app recheck needs`)
if (heap !== opts) bad.push('TYPECHECK_HEAP_MIB and NODE_OPTIONS name different heaps')
if (!/const neededBytes = \(heapMiB \+ 2048\) \* 1024 \*\* 2/.test(step) || !/if \(effective < neededBytes\)/.test(step)) bad.push('the runner-memory guard no longer keeps 2 GiB above the heap')
if (!/pnpm exec tsc --noEmit\n/.test(step) || /continue-on-error|assumeChangesOnlyAffectDirectDependencies|\|\| true/.test(step)) bad.push('the full typecheck no longer runs as a required step')
if (bad.length) { for (const b of bad) console.error('✗ ' + b); process.exit(1) }
console.log(`✓ HYG-275: Typecheck runs the full tsc with a ${heap} MiB heap and a guard 2 GiB above it`)
